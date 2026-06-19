function __mockupWorkerMain(payloadText) {
  var originalDialogs = app.displayDialogs;
  var originalUnits = app.preferences.rulerUnits;

  try {
    app.displayDialogs = DialogModes.NO;
    app.preferences.rulerUnits = Units.PIXELS;

    var payload = parseJson(payloadText);

    if (payload.action === 'analyze') {
      return stringifyJson(analyzeMockup(payload.mockupPath));
    }

    if (payload.action === 'run-item') {
      return stringifyJson(runItem(payload));
    }

    throw new Error('Unsupported action: ' + payload.action);
  } catch (error) {
    return stringifyJson({
      ok: false,
      error: error.message || error.toString(),
    });
  } finally {
    app.displayDialogs = originalDialogs;
    app.preferences.rulerUnits = originalUnits;
  }
}

function analyzeMockup(mockupPath) {
  var mockupFile = new File(mockupPath);

  if (!mockupFile.exists) {
    throw new Error('Mockup not found: ' + mockupPath);
  }

  var doc = app.open(mockupFile);

  try {
    var candidates = [];
    collectCandidates(doc.layers, [], candidates, 0);

    return {
      ok: true,
      mockupPath: mockupPath,
      candidates: candidates,
    };
  } finally {
    doc.close(SaveOptions.DONOTSAVECHANGES);
  }
}

function runItem(payload) {
  var mockupFile = new File(payload.mockupPath);
  var designFile = new File(payload.designPath);

  if (!mockupFile.exists) {
    throw new Error('Mockup not found: ' + payload.mockupPath);
  }

  if (!designFile.exists) {
    throw new Error('Design not found: ' + payload.designPath);
  }

  var doc = app.open(mockupFile);

  try {
    var targetLayer = findLayerByCandidateId(doc.layers, [], payload.candidateId);

    if (!targetLayer) {
      throw new Error('Target smart object could not be resolved for ' + payload.mockupPath);
    }

    if (isLinkedSmartObject(targetLayer)) {
      throw new Error('Linked smart objects are blocked to protect the external source file. Embed the target layer first.');
    }

    replaceSmartObjectContents(doc, targetLayer, payload.designPath);
    exportDocument(doc, payload.outputPath, payload.format, payload.jpegQuality);

    return {
      ok: true,
      outputPath: payload.outputPath,
    };
  } finally {
    doc.close(SaveOptions.DONOTSAVECHANGES);
  }
}

function collectCandidates(layers, segments, bucket, depth) {
  for (var index = 0; index < layers.length; index += 1) {
    var layer = layers[index];
    var nextSegments = segments.slice(0);
    var segment = buildSegment(layer.name, index);
    nextSegments.push(segment);

    if (!layer.visible) {
      continue;
    }

    if (layer.typename === 'LayerSet') {
      collectCandidates(layer.layers, nextSegments, bucket, depth + 1);
      continue;
    }

    if (layer.typename === 'ArtLayer' && layer.kind === LayerKind.SMARTOBJECT) {
      var bounds = layer.bounds;
      var width = toPixels(bounds[2]) - toPixels(bounds[0]);
      var height = toPixels(bounds[3]) - toPixels(bounds[1]);
      var labelSegments = [];

      for (var labelIndex = 0; labelIndex < nextSegments.length; labelIndex += 1) {
        labelSegments.push(stripSegmentIndex(nextSegments[labelIndex]));
      }

      bucket.push({
        id: nextSegments.join('/'),
        name: layer.name,
        label: labelSegments.join(' > '),
        width: width,
        height: height,
        area: Math.max(width, 1) * Math.max(height, 1),
        depth: depth,
        linked: isLinkedSmartObject(layer),
      });
    }
  }
}

function isLinkedSmartObject(layer) {
  try {
    var reference = new ActionReference();
    reference.putIdentifier(charIDToTypeID('Lyr '), layer.id);
    var layerDescriptor = executeActionGet(reference);
    var smartObjectKey = stringIDToTypeID('smartObject');

    if (!layerDescriptor.hasKey(smartObjectKey)) {
      return false;
    }

    var smartObjectDescriptor = layerDescriptor.getObjectValue(smartObjectKey);
    var linkKeys = ['link', 'linked', 'linkMissing'];

    for (var index = 0; index < linkKeys.length; index += 1) {
      var key = stringIDToTypeID(linkKeys[index]);

      if (smartObjectDescriptor.hasKey(key)) {
        return true;
      }
    }
  } catch (error) {
    return false;
  }

  return false;
}

function findLayerByCandidateId(layers, segments, candidateId) {
  for (var index = 0; index < layers.length; index += 1) {
    var layer = layers[index];
    var nextSegments = segments.slice(0);
    nextSegments.push(buildSegment(layer.name, index));

    if (layer.typename === 'LayerSet') {
      var nested = findLayerByCandidateId(layer.layers, nextSegments, candidateId);

      if (nested) {
        return nested;
      }
    }

    if (nextSegments.join('/') === candidateId) {
      return layer;
    }
  }

  return null;
}

function replaceSmartObjectContents(doc, targetLayer, designPath) {
  app.activeDocument = doc;
  doc.activeLayer = targetLayer;
  executeAction(stringIDToTypeID('placedLayerEditContents'), undefined, DialogModes.NO);

  var smartObjectDoc = app.activeDocument;

  try {
    if (shouldReplaceNestedRootSmartObject(smartObjectDoc)) {
      editPrimaryRootSmartObjectContents(smartObjectDoc, designPath);
    } else {
      replaceLeafDocumentContents(smartObjectDoc, designPath);
    }
  } finally {
    smartObjectDoc.close(SaveOptions.SAVECHANGES);
    app.activeDocument = doc;
  }
}

function editPrimaryRootSmartObjectContents(doc, designPath) {
  var nestedLayer = findPrimaryRootSmartObject(doc);

  if (!nestedLayer) {
    throw new Error('Nested smart object could not be resolved.');
  }

  app.activeDocument = doc;
  doc.activeLayer = nestedLayer;
  executeAction(stringIDToTypeID('placedLayerEditContents'), undefined, DialogModes.NO);

  var nestedDoc = app.activeDocument;

  try {
    if (shouldReplaceNestedRootSmartObject(nestedDoc)) {
      editPrimaryRootSmartObjectContents(nestedDoc, designPath);
    } else {
      replaceLeafDocumentContents(nestedDoc, designPath);
    }

    finalizeEditedDocument(nestedDoc);
  } finally {
    nestedDoc.close(SaveOptions.DONOTSAVECHANGES);
    app.activeDocument = doc;
  }
}

function replaceLeafDocumentContents(doc, designPath) {
  var docWidth = toPixels(doc.width);
  var docHeight = toPixels(doc.height);
  var designDoc = app.open(new File(designPath));

  try {
    if (designDoc.layers.length > 1) {
      designDoc.flatten();
    }

    designDoc.activeLayer.duplicate(doc, ElementPlacement.PLACEATBEGINNING);
  } finally {
    designDoc.close(SaveOptions.DONOTSAVECHANGES);
  }

  app.activeDocument = doc;
  var insertedLayer = doc.activeLayer;

  hideOtherRootLayers(doc, insertedLayer);
  fitLayerToCover(insertedLayer, docWidth, docHeight);
}

function shouldReplaceNestedRootSmartObject(doc) {
  var nestedLayer = findPrimaryRootSmartObject(doc);

  if (!nestedLayer) {
    return false;
  }

  var preservableCount = 0;
  var otherVisibleCount = 0;

  for (var index = 0; index < doc.layers.length; index += 1) {
    var layer = doc.layers[index];

    if (!layer.visible || layer === nestedLayer) {
      continue;
    }

    if (shouldPreserveLayer(layer)) {
      preservableCount += 1;
      continue;
    }

    otherVisibleCount += 1;
  }

  return preservableCount > 0 && otherVisibleCount === 0;
}

function findPrimaryRootSmartObject(doc) {
  var bestLayer = null;
  var bestArea = -1;

  for (var index = 0; index < doc.layers.length; index += 1) {
    var layer = doc.layers[index];

    if (!layer.visible) {
      continue;
    }

    if (layer.typename !== 'ArtLayer' || layer.kind !== LayerKind.SMARTOBJECT) {
      continue;
    }

    var bounds = layer.bounds;
    var width = toPixels(bounds[2]) - toPixels(bounds[0]);
    var height = toPixels(bounds[3]) - toPixels(bounds[1]);
    var area = Math.max(width, 1) * Math.max(height, 1);

    if (area > bestArea) {
      bestLayer = layer;
      bestArea = area;
    }
  }

  return bestLayer;
}

function finalizeEditedDocument(doc) {
  if (/\.jpe?g$/i.test(doc.name)) {
    try {
      doc.flatten();
    } catch (error) {}

    var jpegOptions = new JPEGSaveOptions();
    jpegOptions.embedColorProfile = true;
    jpegOptions.matte = MatteType.NONE;
    jpegOptions.quality = 12;
    doc.saveAs(doc.fullName, jpegOptions, true, Extension.LOWERCASE);
    return;
  }

  doc.save();
}

function hideOtherRootLayers(doc, keepLayer) {
  for (var index = 0; index < doc.layers.length; index += 1) {
    var layer = doc.layers[index];

    if (layer === keepLayer) {
      layer.visible = true;
      continue;
    }

    if (shouldPreserveLayer(layer)) {
      layer.visible = true;
      continue;
    }

    try {
      layer.visible = false;
    } catch (error) {}
  }
}

function shouldPreserveLayer(layer) {
  if (layer.typename !== 'ArtLayer') {
    return false;
  }

  return (
    layer.kind === LayerKind.SOLIDFILL ||
    layer.kind === LayerKind.GRADIENTFILL ||
    layer.kind === LayerKind.PATTERNFILL
  );
}

function fitLayerToCover(layer, targetWidth, targetHeight) {
  var bounds = layer.bounds;
  var width = toPixels(bounds[2]) - toPixels(bounds[0]);
  var height = toPixels(bounds[3]) - toPixels(bounds[1]);

  if (width <= 0 || height <= 0) {
    throw new Error('Inserted design has invalid bounds.');
  }

  var scale = Math.max(targetWidth / width, targetHeight / height) * 100;
  layer.resize(scale, scale, AnchorPosition.MIDDLECENTER);

  bounds = layer.bounds;
  var centerX = (toPixels(bounds[0]) + toPixels(bounds[2])) / 2;
  var centerY = (toPixels(bounds[1]) + toPixels(bounds[3])) / 2;
  var deltaX = targetWidth / 2 - centerX;
  var deltaY = targetHeight / 2 - centerY;

  layer.translate(deltaX, deltaY);
}

function exportDocument(doc, outputPath, format, jpegQuality) {
  var outputFile = new File(outputPath);
  var outputFolder = outputFile.parent;

  if (!outputFolder.exists) {
    outputFolder.create();
  }

  if (format === 'jpg') {
    var jpegOptions = new JPEGSaveOptions();
    jpegOptions.embedColorProfile = true;
    jpegOptions.matte = MatteType.NONE;
    jpegOptions.quality = Math.max(0, Math.min(12, Math.round((jpegQuality / 100) * 12)));
    doc.saveAs(outputFile, jpegOptions, true, Extension.LOWERCASE);
    return;
  }

  var pngOptions = new PNGSaveOptions();
  pngOptions.interlaced = false;
  doc.saveAs(outputFile, pngOptions, true, Extension.LOWERCASE);
}

function buildSegment(name, index) {
  return name + '[' + index + ']';
}

function stripSegmentIndex(segment) {
  return segment.replace(/\[\d+\]$/, '');
}

function toPixels(value) {
  if (value && value.as) {
    return value.as('px');
  }

  return Number(value) || 0;
}

function parseJson(text) {
  return eval('(' + text + ')');
}

function stringifyJson(value) {
  if (value === null) {
    return 'null';
  }

  var valueType = typeof value;

  if (valueType === 'string') {
    return '"' + escapeJsonString(value) + '"';
  }

  if (valueType === 'number') {
    return isFinite(value) ? String(value) : 'null';
  }

  if (valueType === 'boolean') {
    return value ? 'true' : 'false';
  }

  if (value instanceof Array) {
    var arrayItems = [];

    for (var arrayIndex = 0; arrayIndex < value.length; arrayIndex += 1) {
      arrayItems.push(stringifyJson(value[arrayIndex]));
    }

    return '[' + arrayItems.join(',') + ']';
  }

  var objectItems = [];

  for (var key in value) {
    if (!value.hasOwnProperty(key)) {
      continue;
    }

    objectItems.push('"' + escapeJsonString(key) + '":' + stringifyJson(value[key]));
  }

  return '{' + objectItems.join(',') + '}';
}

function escapeJsonString(text) {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
}
