const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const {
  IMAGE_EXTENSIONS,
  MOCKUP_EXTENSIONS,
  buildJobMatrix,
  discoverFiles,
  resolveOutputPath,
} = require('../src/shared/batch-utils.cjs');
const { resolveLayerSelection } = require('../src/shared/layer-utils.cjs');
const { runWorker } = require('./python-bridge.cjs');

function toPreviewUrl(filePath) {
  return filePath ? pathToFileURL(filePath).href : '';
}

function decorateAnalysisResults(results, overrides) {
  return results.map((entry) => {
    const overrideId = overrides[entry.mockupPath];
    const { selected, ambiguous, scoredCandidates } = resolveLayerSelection(
      entry.candidates,
      overrideId,
    );

    return {
      ...entry,
      overrideId: overrideId || '',
      selectedCandidateId: selected ? selected.id : '',
      selectedCandidate: selected || null,
      ambiguous,
      needsAttention:
        Boolean(entry.error) || !selected || (entry.candidates.length > 1 && !overrideId),
      candidates: scoredCandidates,
    };
  });
}

class BatchRunner {
  constructor({ settingsStore, onProgress, onState }) {
    this.settingsStore = settingsStore;
    this.onProgress = onProgress;
    this.onState = onState;
    this.currentRun = null;
  }

  getOverrides() {
    return this.settingsStore.get().layerOverrides || {};
  }

  ensureOutputDirectory(outputDir) {
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }
  }

  async analyzeMockups({ mockupsDir }) {
    const mockupPaths = discoverFiles(mockupsDir, MOCKUP_EXTENSIONS);

    if (!mockupPaths.length) {
      throw new Error('No PSD mockups were found in the selected folder.');
    }

    return this.analyzeMockupPaths(mockupPaths);
  }

  async analyzeMockupPaths(mockupPaths) {
    if (!mockupPaths.length) {
      throw new Error('No PSD mockups were supplied.');
    }

    const worker = runWorker({
      payload: {
        mode: 'analyze',
        mockupPaths,
      },
    });

    const result = await worker.promise;

    return decorateAnalysisResults(result.results || [], this.getOverrides());
  }

  async renderProduct({ productId, designPath, templatePaths, outputDir, format = 'png', jpegQuality = 92 }) {
    if (this.currentRun) throw new Error('A render job is already running.');
    if (!designPath || !fs.existsSync(designPath)) throw new Error('Design file was not found.');
    const mockupPaths = (templatePaths || []).filter((item) => path.extname(item).toLowerCase() === '.psd');
    if (!mockupPaths.length) throw new Error('Select at least one PSD template.');
    this.ensureOutputDirectory(outputDir);
    const analysis = await this.analyzeMockupPaths(mockupPaths);
    const blocked = analysis.filter((entry) => entry.selectedCandidate?.linked);
    if (blocked.length) {
      throw new Error(`Linked smart object blocked: ${blocked.map((item) => path.basename(item.mockupPath)).join(', ')}`);
    }
    const selections = new Map(analysis.filter((item) => item.selectedCandidate)
      .map((item) => [item.mockupPath, item]));
    const items = mockupPaths.map((mockupPath, index) => {
      const entry = selections.get(mockupPath);
      if (!entry) throw new Error(`No smart object target found in ${path.basename(mockupPath)}.`);
      return {
        mockupPath,
        designPath,
        outputPath: resolveOutputPath({
          designSlug: productId || path.basename(designPath, path.extname(designPath)),
          mockupSlug: `${String(index + 1).padStart(2, '0')}-${path.basename(mockupPath, '.psd')}`,
          outputDir,
          extension: format === 'jpg' ? '.jpg' : '.png',
          overwrite: true,
        }),
        candidateId: entry.selectedCandidate.id,
        candidateIds: entry.candidates.map((candidate) => candidate.id),
        candidateLabel: entry.selectedCandidate.label,
      };
    });
    const events = [];
    const runner = runWorker({
      payload: { mode: 'run', format, jpegQuality, items },
      onEvent: (event) => {
        events.push(event);
        this.onProgress({ ...event, productId, previewUrl: toPreviewUrl(event.outputPath) });
      },
    });
    this.currentRun = { runner, cancelled: false };
    try {
      const result = await runner.promise;
      const failed = events.filter((event) => event.status === 'error');
      if (failed.length) throw new Error(failed.map((event) => event.error).join(' | '));
      return {
        analysis,
        summary: result.summary,
        outputs: events.filter((event) => event.status === 'completed').map((event, index) => ({
          rank: index + 1,
          outputPath: event.outputPath,
          mockupPath: event.mockupPath,
          previewUrl: toPreviewUrl(event.outputPath),
        })),
      };
    } finally {
      this.currentRun = null;
    }
  }

  async start(request) {
    if (this.currentRun) {
      throw new Error('A batch is already running.');
    }

    const mockupPaths = discoverFiles(request.mockupsDir, MOCKUP_EXTENSIONS);
    const designPaths = discoverFiles(request.designsDir, IMAGE_EXTENSIONS);

    if (!mockupPaths.length) {
      throw new Error('No PSD mockups were found in the selected folder.');
    }

    if (!designPaths.length) {
      throw new Error('No PNG/JPG designs were found in the selected folder.');
    }

    this.ensureOutputDirectory(request.outputDir);

    const analysisResults = await this.analyzeMockups({
      mockupsDir: request.mockupsDir,
    });
    const selectionByMockup = Object.fromEntries(
      analysisResults
        .filter((entry) => entry.selectedCandidate)
        .map((entry) => [entry.mockupPath, entry.selectedCandidate]),
    );
    const analysisByMockup = Object.fromEntries(
      analysisResults.map((entry) => [entry.mockupPath, entry]),
    );
    const jobs = buildJobMatrix(mockupPaths, designPaths).map((job) => {
      const analysisEntry = analysisByMockup[job.mockupPath] || null;
      const outputPath = resolveOutputPath({
        designSlug: job.designSlug,
        mockupSlug: job.mockupSlug,
        outputDir: request.outputDir,
        extension: request.format === 'jpg' ? '.jpg' : '.png',
        overwrite: request.overwrite,
      });

      return {
        ...job,
        outputPath,
        candidate: selectionByMockup[job.mockupPath] || null,
        candidateIds: analysisEntry ? analysisEntry.candidates.map((candidate) => candidate.id) : [],
      };
    });
    const runnableJobs = jobs.filter((job) => job.candidate);
    const skippedJobs = jobs.filter((job) => !job.candidate);

    if (!runnableJobs.length) {
      const detail = analysisResults
        .map((entry) =>
          `${path.basename(entry.mockupPath)}: ${
            entry.error || 'No visible smart object candidate was detected.'
          }`,
        )
        .join(' | ');

      throw new Error(
        `No valid smart object candidates were found. ${detail}`,
      );
    }

    this.onState({
      status: 'running',
      total: jobs.length,
      analysis: analysisResults,
    });

    for (const skippedJob of skippedJobs) {
      const analysisEntry = analysisByMockup[skippedJob.mockupPath];
      this.onProgress({
        phase: 'render',
        status: 'error',
        current: 0,
        total: jobs.length,
        designPath: skippedJob.designPath,
        mockupPath: skippedJob.mockupPath,
        designName: path.basename(skippedJob.designPath),
        mockupName: path.basename(skippedJob.mockupPath),
        outputPath: skippedJob.outputPath,
        error:
          analysisEntry && analysisEntry.error
            ? analysisEntry.error
            : 'No visible smart object candidate was detected for this mockup.',
      });
    }

    const runner = runWorker({
      payload: {
        mode: 'run',
        format: request.format,
        jpegQuality: request.jpegQuality,
        items: runnableJobs.map((job) => ({
          mockupPath: job.mockupPath,
          designPath: job.designPath,
          outputPath: job.outputPath,
          candidateId: job.candidate.id,
          candidateIds: job.candidateIds,
          candidateLabel: job.candidate.label,
        })),
      },
      onEvent: (event) => {
        const payload = event.outputPath
          ? {
              ...event,
              previewUrl: toPreviewUrl(event.outputPath),
            }
          : event;

        this.onProgress(payload);
      },
    });

    this.currentRun = {
      runner,
      cancelled: false,
    };

    runner.promise
      .then((result) => {
        const summary = {
          total: jobs.length,
          completed: result.summary ? result.summary.completed : 0,
          failed: (result.summary ? result.summary.failed : 0) + skippedJobs.length,
        };

        this.onState({
          status: 'completed',
          total: jobs.length,
          summary,
        });
      })
      .catch((error) => {
        if (this.currentRun && this.currentRun.cancelled) {
          this.onState({
            status: 'cancelled',
            total: jobs.length,
            error: error.message,
          });
          return;
        }

        this.onState({
          status: 'error',
          total: jobs.length,
          error: error.message,
        });
      })
      .finally(() => {
        this.currentRun = null;
      });

    return {
      total: jobs.length,
      jobs,
      analysis: analysisResults,
    };
  }

  cancel() {
    if (!this.currentRun) {
      return false;
    }

    this.currentRun.cancelled = true;
    this.currentRun.runner.cancel();
    return true;
  }
}

module.exports = {
  BatchRunner,
  decorateAnalysisResults,
  toPreviewUrl,
};
