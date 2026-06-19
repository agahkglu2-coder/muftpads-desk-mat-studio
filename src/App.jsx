import React, { useEffect, useMemo, useState } from 'react';

const STAGES = [
  'competitors_collected', 'research_ready', 'prompt_ready', 'awaiting_design',
  'design_validated', 'mockups_ready', 'seo_ready', 'awaiting_approval', 'approved', 'etsy_draft',
];

const LABELS = {
  competitors_collected: 'Competitors', research_ready: 'Research', prompt_ready: 'Prompt',
  awaiting_design: 'Design needed', design_validated: 'Design ready', mockups_ready: 'Mockups',
  seo_ready: 'SEO ready', awaiting_approval: 'Final review', approved: 'Approved', etsy_draft: 'Etsy draft',
};

function fileName(value = '') { return value.split(/[\\/]/).pop() || value; }
function listingOf(product) { return product?.listing?.listing || product?.listing || {}; }

function App() {
  const [state, setState] = useState({ batches: [], products: [], settings: {}, secrets: {} });
  const [selectedId, setSelectedId] = useState('');
  const [batchName, setBatchName] = useState('Desk mat research');
  const [urls, setUrls] = useState('');
  const [templates, setTemplates] = useState([]);
  const [keywords, setKeywords] = useState('desk mat, gaming setup, desk decor');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState(null);
  const [settingsDraft, setSettingsDraft] = useState({});
  const [secretDraft, setSecretDraft] = useState({
    anthropicApiKey: '', etsyKeystring: '', etsySharedSecret: '',
  });
  const [oauthCallback, setOauthCallback] = useState('');
  const [listingDraft, setListingDraft] = useState({ title: '', tags: '', description: '' });

  const product = useMemo(
    () => state.products.find((item) => item.id === selectedId) || state.products[0] || null,
    [state.products, selectedId],
  );

  async function refresh(preferredId) {
    const next = await window.mockupApi.getStudioState();
    setState(next);
    setSettingsDraft(next.settings || {});
    if (preferredId) setSelectedId(preferredId);
    else if (!selectedId && next.products[0]) setSelectedId(next.products[0].id);
  }

  useEffect(() => { refresh().catch((error) => setMessage({ type: 'error', text: error.message })); }, []);
  useEffect(() => {
    const listing = listingOf(product);
    setListingDraft({
      title: listing.title || '',
      tags: Array.isArray(listing.tags) ? listing.tags.join(', ') : '',
      description: listing.description || '',
    });
  }, [product?.id, product?.updated_at]);

  async function run(label, action, preferredId) {
    setBusy(label);
    setMessage(null);
    try {
      const result = await action();
      await refresh(preferredId || product?.id);
      setMessage({ type: 'success', text: `${label} completed.` });
      return result;
    } catch (error) {
      setMessage({ type: 'error', text: error.message });
      return null;
    } finally {
      setBusy('');
    }
  }

  async function createBatch() {
    const created = await run('Create research batch', () => window.mockupApi.createBatch(batchName));
    if (created?.product?.id) setSelectedId(created.product.id);
  }

  async function chooseDesign() {
    const files = await window.mockupApi.chooseFile({
      title: 'Select flat desk mat artwork', filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg'] }],
    });
    if (files[0]) await run('Validate design', () => window.mockupApi.importDesign({ productId: product.id, filePath: files[0] }));
  }

  async function chooseTemplates() {
    const files = await window.mockupApi.chooseFile({
      title: 'Select PSD mockup templates', multiple: true, filters: [{ name: 'Photoshop', extensions: ['psd'] }],
    });
    if (files.length) setTemplates(files);
  }

  async function saveSettings() {
    await run('Save settings', async () => {
      await window.mockupApi.saveSettings(settingsDraft);
      const secrets = Object.fromEntries(Object.entries(secretDraft).filter(([, value]) => value));
      if (Object.keys(secrets).length) await window.mockupApi.saveSecrets(secrets);
    });
    setSecretDraft({ anthropicApiKey: '', etsyKeystring: '', etsySharedSecret: '' });
  }

  async function saveListing() {
    await run('Save listing', () => window.mockupApi.saveListing({
      productId: product.id,
      patch: {
        title: listingDraft.title,
        tags: listingDraft.tags.split(',').map((item) => item.trim()).filter(Boolean),
        description: listingDraft.description,
      },
    }));
  }

  const stageIndex = product ? STAGES.indexOf(product.stage) : -1;
  const template = settingsDraft.listingTemplate || {};
  const profile = settingsDraft.productionProfile || {};

  return (
    <main className="studio-shell">
      <header className="studio-header">
        <div>
          <span className="eyebrow">Muftpads Production OS</span>
          <h1>Desk Mat Studio</h1>
          <p>Competitor research, original design briefing, Photoshop mockups, Etsy SEO and draft publishing.</p>
        </div>
        <div className="connection-row">
          <span className={`chip ${state.secrets.anthropicConfigured ? 'chip-ok' : 'chip-warn'}`}>Claude</span>
          <span className={`chip ${state.secrets.etsyConfigured ? 'chip-ok' : 'chip-warn'}`}>Etsy API</span>
          <span className={`chip ${state.secrets.etsyConnected ? 'chip-ok' : 'chip-warn'}`}>Shop OAuth</span>
        </div>
      </header>

      {message ? <div className={`message ${message.type}`}>{message.text}</div> : null}

      <section className="studio-grid">
        <aside className="panel sidebar">
          <div className="panel-heading"><div><span className="eyebrow">Projects</span><h2>Research batches</h2></div></div>
          <div className="inline-form">
            <input className="field-input" value={batchName} onChange={(event) => setBatchName(event.target.value)} />
            <button className="primary-button" disabled={Boolean(busy)} onClick={createBatch}>New</button>
          </div>
          <div className="product-list">
            {state.products.map((item) => (
              <button className={`product-button ${item.id === product?.id ? 'active' : ''}`} key={item.id} onClick={() => setSelectedId(item.id)}>
                <strong>{item.name}</strong><small>{LABELS[item.stage]}</small>
              </button>
            ))}
          </div>
          {product ? <div className="timeline">
            {STAGES.map((stage, index) => <div className={`timeline-item ${index <= stageIndex ? 'done' : ''}`} key={stage}>
              <span>{index + 1}</span><small>{LABELS[stage]}</small>
            </div>)}
          </div> : null}
        </aside>

        <div className="workspace-stack">
          {!product ? <section className="panel empty-panel">Create a research batch to begin.</section> : <>
            <section className="panel workflow-card">
              <div className="panel-heading"><div><span className="eyebrow">1. Market research</span><h2>Competitor sources</h2></div><span className="status-pill status-ready">{LABELS[product.stage]}</span></div>
              <textarea className="field-input textarea" value={urls} onChange={(event) => setUrls(event.target.value)} placeholder="One Etsy listing or shop URL per line" />
              <div className="action-row two">
                <button className="ghost-button" disabled={Boolean(busy)} onClick={() => run('Collect competitors', () => window.mockupApi.collectCompetitors({ batchId: product.batch_id, urls: urls.split(/\r?\n/).map((item) => item.trim()).filter(Boolean) }))}>Collect via Etsy API</button>
                <button className="primary-button" disabled={Boolean(busy) || stageIndex > 0} onClick={() => run('Analyze market', () => window.mockupApi.analyzeResearch({ productId: product.id }))}>Create original brief</button>
              </div>
              {product.brief ? <div className="brief-box"><strong>{product.brief.recommendedConcept}</strong><p>{product.brief.rationale}</p></div> : null}
              {product.prompt_text ? <label className="field-card"><span className="field-label">ChatGPT image prompt</span><textarea className="field-input prompt-output" readOnly value={product.prompt_text} /></label> : null}
            </section>

            <section className="panel workflow-card">
              <div className="panel-heading"><div><span className="eyebrow">2. Artwork</span><h2>Validate and render</h2></div></div>
              <div className="file-summary"><strong>{fileName(product.designPath) || 'No design selected'}</strong><small>{product.validation ? `${product.validation.width || '?'} x ${product.validation.height || '?'}` : 'Production profile validation pending'}</small></div>
              {product.validation?.errors?.length ? <div className="message error">{product.validation.errors.join(' ')}</div> : null}
              <div className="action-row three">
                <button className="ghost-button" disabled={Boolean(busy) || product.stage !== 'awaiting_design'} onClick={chooseDesign}>Import design</button>
                <button className="ghost-button" disabled={Boolean(busy)} onClick={chooseTemplates}>Select PSDs ({templates.length})</button>
                <button className="primary-button" disabled={Boolean(busy) || product.stage !== 'design_validated' || !templates.length} onClick={() => run('Render mockups', () => window.mockupApi.renderMockups({ productId: product.id, templatePaths: templates }))}>Render product</button>
              </div>
              {product.mockups?.length ? <div className="mockup-strip">{product.mockups.map((item) => <article key={item.outputPath}><img src={item.previewUrl} alt="Mockup" /><small>#{item.rank} {fileName(item.outputPath)}</small></article>)}</div> : null}
            </section>

            <section className="panel workflow-card">
              <div className="panel-heading"><div><span className="eyebrow">3. Listing</span><h2>SEO and final review</h2></div></div>
              <label className="field-card"><span className="field-label">Keyword evidence</span><input className="field-input" value={keywords} onChange={(event) => setKeywords(event.target.value)} /></label>
              <button className="primary-button wide" disabled={Boolean(busy) || product.stage !== 'mockups_ready'} onClick={() => run('Generate SEO', () => window.mockupApi.generateListing({ productId: product.id, keywordSeeds: keywords.split(',').map((item) => item.trim()).filter(Boolean) }))}>Analyze images and generate listing</button>
              {product.compliance?.blocked ? <div className="message error">Compliance blocked: {product.compliance.reason}</div> : null}
              {product.listing ? <div className="listing-editor">
                <label><span className="field-label">Title</span><input className="field-input" value={listingDraft.title} onChange={(event) => setListingDraft({ ...listingDraft, title: event.target.value })} /></label>
                <label><span className="field-label">13 tags</span><textarea className="field-input" value={listingDraft.tags} onChange={(event) => setListingDraft({ ...listingDraft, tags: event.target.value })} /></label>
                <label><span className="field-label">Description</span><textarea className="field-input description-editor" value={listingDraft.description} onChange={(event) => setListingDraft({ ...listingDraft, description: event.target.value })} /></label>
                <div className="action-row three">
                  <button className="ghost-button" disabled={Boolean(busy)} onClick={saveListing}>Save edits</button>
                  <button className="primary-button" disabled={Boolean(busy) || product.stage !== 'awaiting_approval' || product.compliance?.blocked} onClick={() => run('Approve product', () => window.mockupApi.approveProduct(product.id))}>Final approve</button>
                  <button className="primary-button" disabled={Boolean(busy) || product.stage !== 'approved'} onClick={() => run('Create Etsy draft', () => window.mockupApi.publishProduct(product.id))}>Upload Etsy draft</button>
                </div>
              </div> : null}
            </section>
          </>}

          <section className="panel workflow-card settings-panel">
            <div className="panel-heading"><div><span className="eyebrow">Configuration</span><h2>Production and Etsy</h2></div></div>
            <div className="form-grid">
              <label><span className="field-label">Anthropic API key</span><input type="password" className="field-input" value={secretDraft.anthropicApiKey} onChange={(event) => setSecretDraft({ ...secretDraft, anthropicApiKey: event.target.value })} placeholder={state.secrets.anthropicConfigured ? 'Configured' : 'Required'} /></label>
              <label><span className="field-label">Etsy keystring</span><input type="password" className="field-input" value={secretDraft.etsyKeystring} onChange={(event) => setSecretDraft({ ...secretDraft, etsyKeystring: event.target.value })} placeholder={state.secrets.etsyConfigured ? 'Configured' : 'Required'} /></label>
              <label><span className="field-label">Etsy shared secret</span><input type="password" className="field-input" value={secretDraft.etsySharedSecret} onChange={(event) => setSecretDraft({ ...secretDraft, etsySharedSecret: event.target.value })} placeholder={state.secrets.etsyConfigured ? 'Configured' : 'Required'} /></label>
              <label><span className="field-label">Registered HTTPS callback URL</span><input className="field-input" value={settingsDraft.etsyRedirectUri || ''} onChange={(event) => setSettingsDraft({ ...settingsDraft, etsyRedirectUri: event.target.value })} placeholder="https://agahkglu2-coder.github.io/muftpads-desk-mat-studio/etsy-callback.html" /></label>
              <label><span className="field-label">Mockup output folder</span><div className="field-row"><input className="field-input" value={settingsDraft.outputDir || ''} onChange={(event) => setSettingsDraft({ ...settingsDraft, outputDir: event.target.value })} /><button className="ghost-button" onClick={async () => { const value = await window.mockupApi.chooseDirectory(settingsDraft.outputDir); if (value) setSettingsDraft({ ...settingsDraft, outputDir: value }); }}>Browse</button></div></label>
              <label><span className="field-label">Shop ID</span><input className="field-input" value={template.shopId || ''} onChange={(event) => setSettingsDraft({ ...settingsDraft, listingTemplate: { ...template, shopId: event.target.value } })} /></label>
              <label><span className="field-label">Taxonomy ID</span><input className="field-input" value={template.taxonomyId || ''} onChange={(event) => setSettingsDraft({ ...settingsDraft, listingTemplate: { ...template, taxonomyId: event.target.value } })} /></label>
              <label><span className="field-label">Shipping profile ID</span><input className="field-input" value={template.shippingProfileId || ''} onChange={(event) => setSettingsDraft({ ...settingsDraft, listingTemplate: { ...template, shippingProfileId: event.target.value } })} /></label>
              <label><span className="field-label">Size property ID</span><input className="field-input" value={template.sizePropertyId || ''} onChange={(event) => setSettingsDraft({ ...settingsDraft, listingTemplate: { ...template, sizePropertyId: event.target.value } })} /></label>
              <label><span className="field-label">Master pixels</span><div className="field-row"><input className="field-input" type="number" value={profile.widthPx || ''} onChange={(event) => setSettingsDraft({ ...settingsDraft, productionProfile: { ...profile, widthPx: Number(event.target.value) } })} /><input className="field-input" type="number" value={profile.heightPx || ''} onChange={(event) => setSettingsDraft({ ...settingsDraft, productionProfile: { ...profile, heightPx: Number(event.target.value) } })} /></div></label>
            </div>
            <div className="action-row two"><button className="primary-button" disabled={Boolean(busy)} onClick={saveSettings}>Save configuration</button><button className="ghost-button" disabled={!state.secrets.etsyConfigured || Boolean(busy)} onClick={() => run('Open Etsy authorization', () => window.mockupApi.connectEtsy())}>Connect Etsy shop</button></div>
            <label className="field-card"><span className="field-label">OAuth callback URL from browser</span><div className="field-row"><input className="field-input" value={oauthCallback} onChange={(event) => setOauthCallback(event.target.value)} placeholder="Paste the full redirected URL containing code= and state=" /><button className="primary-button" disabled={!oauthCallback || Boolean(busy)} onClick={() => run('Complete Etsy connection', () => window.mockupApi.completeEtsy(oauthCallback))}>Complete</button></div><small className="field-note">After approving on Etsy, copy the complete HTTPS URL from the browser address bar and paste it here.</small></label>
            <div className="variation-grid">{(template.variations || []).map((variation) => <span className="chip chip-accent" key={variation.name}>{variation.name} · ${variation.price}</span>)}</div>
          </section>
        </div>
      </section>
      {busy ? <div className="busy-overlay"><div><span className="spinner" />{busy}...</div></div> : null}
    </main>
  );
}

export default App;
