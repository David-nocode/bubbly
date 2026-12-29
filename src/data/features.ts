export interface ProductFeature {
  id: string;
  index: string;
  shortLabel: string;
  title: string;
  tagline: string;
  description: string;
  image: string;
  imageObjectClass?: string;
  fallbackGradient: string;
  specs: Array<{ label: string; value: string }>;
}

export type GradientThemeId = 'red-pink' | 'orange-yellow';

export interface ProductGradientOption {
  id: GradientThemeId;
  name: string;
  topColor: string;
  bottomColor: string;
  liquidTint: string;
}

export const PRODUCT_GRADIENTS: ProductGradientOption[] = [
  {
    id: 'red-pink',
    name: 'Red & Pink',
    topColor: '#FD3B40',
    bottomColor: '#FD7094',
    liquidTint: '#FD7094',
  },
  {
    id: 'orange-yellow',
    name: 'Orange & Yellow',
    topColor: '#FE8100',
    bottomColor: '#FEC600',
    liquidTint: '#FE9E00',
  },
];

export const PRODUCT_FEATURES: ProductFeature[] = [
  {
    id: 'aesthetic-bridal-finishes',
    index: '01',
    shortLabel: 'Bridal Finishes',
    title: 'Aesthetic Bridal Finishes',
    tagline: 'Photo-ready palettes built for editorial ceremonies.',
    description:
      'Available in signature Red & Pink and Orange & Yellow gradient editions instead of flat toy colors. Designed to sit seamlessly beside tailored silk, florals, and heirloom bridal portraits.',
    image: '/assets/aistudio/wd_bbly_pose2_36b6e0c6.jpeg',
    imageObjectClass: 'object-bottom',
    fallbackGradient: 'from-[#F5F2EC] via-[#E8DFD3] to-[#D4C3AD]',
    specs: [
      { label: 'Curated Palette', value: 'Red & Pink · Orange & Yellow' },
      { label: 'Surface Treatment', value: 'Velvet matte finish & metallic trim' },
      { label: 'Brand Mark', value: 'Subtle debossed logo on lower handle only' },
    ],
  },
  {
    id: 'hands-free-crossbody-strap',
    index: '02',
    shortLabel: 'Crossbody Strap',
    title: 'Hands-Free Crossbody Strap',
    tagline: 'Wears like a clutch between toasts and grand exits.',
    description:
      'Features reinforced metal strap loops paired with a detachable pearl chain, gold-tone chain, or vegan leather strap so it wears like a fashion clutch—keeping your hands free for bouquets, flutes, and photos.',
    image: '/assets/aistudio/bbly_clsup_side_55bbcc93.webp',
    fallbackGradient: 'from-[#EFECE6] via-[#DFD6C7] to-[#C8B9A3]',
    specs: [
      { label: 'Hardware', value: 'Reinforced brushed champagne D-ring loops' },
      { label: 'Included Straps', value: 'Pearl chain · Gold-tone chain · Vegan leather' },
      { label: 'Carry Profile', value: 'Balanced upright hang for spill-free wear' },
    ],
  },
  {
    id: 'usbc-power-bank',
    index: '03',
    shortLabel: 'USB-C + Power Bank',
    title: 'USB-C Rechargeable + Power Bank',
    tagline: 'All-night bubble output with emergency phone charging.',
    description:
      'Powered by a built-in 3,000mAh lithium battery with a two-way USB-C port—eliminating disposable AA batteries while doubling as an emergency phone charger during events.',
    image: '/assets/aistudio/bbly_pckg_8288d6a3.jpeg',
    imageObjectClass: 'object-center',
    fallbackGradient: 'from-[#EAE6DE] via-[#D8D0C2] to-[#BCAE9A]',
    specs: [
      { label: 'Battery Capacity', value: '3,000mAh high-density lithium cell' },
      { label: 'Port Architecture', value: 'Bi-directional USB-C fast charge & output' },
      { label: 'Event Runtime', value: 'Up to 4 hours continuous burst per charge' },
    ],
  },
  {
    id: 'leakproof-stainfree',
    index: '04',
    shortLabel: 'Leak-Proof System',
    title: 'Leak-Proof & Stain-Free System',
    tagline: 'Engineered for satin, kente, and flash photography.',
    description:
      'Engineered with a sealed internal reservoir to prevent spills while hanging on a shoulder strap, a silicone waterproof port cover, and a clear-drying, non-slip bubble formula that will not stain satin, kente, or makeup.',
    image: '/assets/aistudio/bbly_schl_0b84265c.webp',
    fallbackGradient: 'from-[#F1EDE5] via-[#DFD5C5] to-[#C2B094]',
    specs: [
      { label: 'Reservoir Seal', value: 'Internal gasket-locked fluted chamber' },
      { label: 'Ingress Protection', value: 'Flush silicone waterproof USB-C port cover' },
      { label: 'Formula Safety', value: 'Clear-drying, non-slip, fabric & makeup safe' },
    ],
  },
];
