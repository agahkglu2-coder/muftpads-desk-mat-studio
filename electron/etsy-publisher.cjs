const fs = require('node:fs');

class EtsyDraftPublisher {
  constructor({ database, etsyClient }) {
    this.database = database;
    this.etsyClient = etsyClient;
  }

  async createDraft(product, template) {
    if (product.stage !== 'approved') throw new Error('Product must be approved before Etsy upload.');
    const existing = this.database.findPublishAttempt(product.id);
    if (existing?.etsy_listing_id) {
      return { listingId: existing.etsy_listing_id, reused: true };
    }
    this.validateTemplate(template);
    const listing = product.listing?.listing || product.listing;
    if (!listing?.title || !listing?.description) throw new Error('Approved product has no listing content.');
    this.database.savePublishAttempt(product.id, { status: 'creating' });
    try {
      const draft = await this.etsyClient.request(`/application/shops/${template.shopId}/listings`, {
        method: 'POST', auth: true,
        body: {
          quantity: Number(template.quantity || 10),
          title: listing.title,
          description: listing.description,
          price: Number(template.variations[0].price),
          who_made: template.whoMade || 'i_did',
          when_made: template.whenMade || 'made_to_order',
          taxonomy_id: Number(template.taxonomyId),
          shipping_profile_id: Number(template.shippingProfileId),
          should_auto_renew: false,
          is_supply: false,
          tags: listing.tags,
        },
      });
      const listingId = String(draft.listing_id);
      this.database.savePublishAttempt(product.id, { status: 'inventory', etsyListingId: listingId, response: draft });
      await this.updateInventory(listingId, template);
      const images = product.mockups || [];
      for (let index = 0; index < images.length; index += 1) {
        await this.uploadImage(listingId, images[index].outputPath || images[index], index + 1);
      }
      this.database.savePublishAttempt(product.id, {
        status: 'completed', etsyListingId: listingId, response: { listingId, imageCount: images.length },
      });
      this.database.updateProduct(product.id, { stage: 'etsy_draft', etsyListingId: listingId, error: '' });
      return { listingId, imageCount: images.length, reused: false };
    } catch (error) {
      this.database.savePublishAttempt(product.id, { status: 'error', response: { error: error.message } });
      throw error;
    }
  }

  validateTemplate(template) {
    const missing = [
      ['shopId', 'shop ID'],
      ['taxonomyId', 'taxonomy ID'],
      ['shippingProfileId', 'shipping profile ID'],
      ['sizePropertyId', 'size property ID'],
    ].filter(([key]) => !String(template?.[key] || '').trim()).map(([, label]) => label);
    if (missing.length) throw new Error(`Complete the Etsy listing template: ${missing.join(', ')}.`);
    if (!Array.isArray(template.variations) || !template.variations.length) {
      throw new Error('Add at least one priced desk mat variation.');
    }
  }

  async updateInventory(listingId, template) {
    const products = template.variations.map((variation, index) => ({
      sku: variation.sku || `${template.skuPrefix || 'MUFT'}-${String(index + 1).padStart(2, '0')}`,
      property_values: [{
        property_id: Number(template.sizePropertyId),
        property_name: 'Size',
        values: [variation.name],
      }],
      offerings: [{
        price: Number(variation.price),
        quantity: Number(variation.quantity || template.quantity || 10),
        is_enabled: true,
      }],
    }));
    return this.etsyClient.request(`/application/listings/${listingId}/inventory`, {
      method: 'PUT', auth: true,
      body: { products, price_on_property: [Number(template.sizePropertyId)], quantity_on_property: [], sku_on_property: [] },
    });
  }

  async uploadImage(listingId, filePath, rank) {
    if (!filePath || !fs.existsSync(filePath)) throw new Error(`Mockup image not found: ${filePath}`);
    const form = new FormData();
    const bytes = fs.readFileSync(filePath);
    form.append('image', new Blob([bytes]), filePath.split(/[\\/]/).pop());
    form.append('rank', String(rank));
    return this.etsyClient.request(`/application/listings/${listingId}/images`, {
      method: 'POST', auth: true, body: form,
    });
  }
}

module.exports = { EtsyDraftPublisher };
