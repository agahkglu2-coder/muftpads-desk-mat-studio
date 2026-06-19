export const PROFILE_CONFIG = {
  deskMat: {
    id: 'deskMat',
    brand: 'Muftpads',
    productName: 'desk mat',
    productDescription: 'desk mat / extended mouse pad',
    fallbackTag: 'desk mat',
    categorySuggestion: 'Mouse Pads',
    descriptionWordRange: [220, 340],
    productTerms: ['desk mat', 'mouse pad', 'desk pad', 'gaming mouse pad', 'large desk pad'],
    requiredDescriptionPhrases: ['Muftpads', '100% Neoprene', '3mm thickness'],
    seedLibrary: [
      'desk mat', 'mouse pad', 'large mouse pad', 'gaming mouse pad', 'desk pad',
      'aesthetic desk mat', 'desk setup decor', 'home office decor', 'battlestation mat',
      'non slip mouse pad', 'stitched edge mat', 'kawaii desk mat', 'lofi desk mat',
      'cottagecore mat', 'minimalist mat',
    ],
    unsupportedClaims: ['leather', 'genuine leather', 'rgb', 'wireless charging', 'personalized'],
    verifiedFacts: [
      'Muftpads brand',
      '100% Neoprene',
      '3mm thickness',
      'micro-fiber surface',
      'non-slip rubber base',
      'stitched edges',
      'vibrant printed artwork',
    ],
  },
  tshirt: {
    id: 'tshirt',
    brand: 'MuftTees',
    productName: 'graphic t-shirt',
    productDescription: 'graphic t-shirt / graphic tee',
    fallbackTag: 'graphic tee',
    categorySuggestion: 'T-Shirts',
    descriptionWordRange: [180, 280],
    productTerms: ['graphic tee', 't-shirt', 'tshirt', 'shirt', 'graphic shirt', 'unisex shirt'],
    requiredDescriptionPhrases: ['MuftTees'],
    seedLibrary: [
      'tshirt', 'shirt', 'graphic tee', 't-shirt', 'graphic shirt',
      'funny shirt', 'teacher shirt', 'mom shirt', 'dad shirt', 'retro shirt',
      'vintage tee', 'aesthetic shirt', 'cute shirt', 'gift for her', 'gift for him',
      'birthday shirt', 'book lover shirt', 'dog mom shirt', 'coffee shirt',
      'nurse shirt', 'gamer shirt',
    ],
    unsupportedClaims: [
      '100% cotton', 'organic cotton', 'bella canvas', 'comfort colors', 'dtg',
      'dtf', 'screen print', 'embroidered', 'vinyl', 'personalized', 'oversized fit',
    ],
    verifiedFacts: [
      'MuftTees brand',
      'quality printed graphic',
      'comfortable everyday wear',
    ],
  },
};

export function getProfile(profileId) {
  return PROFILE_CONFIG[profileId === 'tshirt' ? 'tshirt' : 'deskMat'];
}
