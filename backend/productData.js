// ============================================================
// NUBOKIND PRODUCT DATA
// Single source of truth for product info used in prompts.
// Update prices here — they will flow into all blog/sales prompts.
// ============================================================

const products = [
  {
    id: "ele-ring-teether",
    name: "ELE Ring Teether Set",
    price: "₹599",
    url: "https://nubokind.com/products/ele-ring-teether-set-green-and-blue?variant=43158621290611",
    image: "https://res.cloudinary.com/dgqcdiyad/image/upload/f_auto,q_auto/ele-teether-blue-beige__wljswi",
    bestFor: "teething, teething relief, oral motor development, grasping",
    keywords: ["ring teether", "teething ring", "silicone teether", "baby teether", "teether for baby", "best teether for babies", "teether for 4 month baby", "bis certified teether", "baby teether india"]
  },
  {
    id: "kiko-teether",
    name: "Kiko No-Drop Newborn Teether",
    price: "₹449",
    url: "https://nubokind.com/products/kiko-no-drop-newborn-teether?variant=43747723313267",
    image: "https://res.cloudinary.com/dgqcdiyad/image/upload/f_auto,q_auto/kiko_teether_baby_hand_green_b23ujn",
    bestFor: "early teething in newborns, teethers that won't fall on the floor, grip and hand-to-mouth skills",
    keywords: ["newborn teether", "teether for newborn", "teether for 3 month baby", "teethers for 3 month old", "no drop teether", "first teether for baby", "silicone teether safe for newborns", "best teethers for newborns"]
  },
  {
    id: "cloth-book-set",
    name: "High Contrast Cloth Book Set",
    price: "₹549",
    url: "https://nubokind.com/products/high-contrast-cloth-book-set?variant=44128831012979",
    image: "https://res.cloudinary.com/dgqcdiyad/image/upload/f_auto,q_auto/cloth_book_uu9rnk",
    bestFor: "newborn visual development, high contrast images, tummy time, early reading and bonding, soft books",
    keywords: ["high contrast books", "cloth book", "infant cloth books", "soft books for infants", "black and white books for newborns", "crinkle books for babies", "high contrast images for newborns", "tummy time book"]
  },
  {
    id: "newborn-gift-kit",
    name: "Newborn Gift Kit",
    price: "₹449",
    url: "https://nubokind.com/products/high-contrast-newborn-essential-kit?variant=44237127811187",
    image: "https://res.cloudinary.com/dgqcdiyad/image/upload/f_auto,q_auto/montessori_kit_gysxiw",
    bestFor: "newborn gifts, baby shower gifts, Montessori-inspired starter kits, high contrast visual stimulation",
    keywords: ["newborn gift", "what to gift newborn baby", "newborn gift ideas india", "baby shower gifts", "best toys for baby showers", "montessori toys for newborns", "newborn essentials kit"]
  },
  {
    id: "flashcards-banner",
    name: "High Contrast Flashcards & Tummy Time Banner",
    price: "₹299",
    url: "https://nubokind.com/products/high-contrast-flashcards-tummy-time-banner?variant=44938650714227",
    image: "https://res.cloudinary.com/dgqcdiyad/image/upload/v1785340940/Screenshot_2026-07-29_213203_m2n6fd.png",
    bestFor: "tummy time, newborn visual development, high contrast flashcards, focus and tracking",
    keywords: ["high contrast flash cards", "high contrast flashcards", "newborn flashcards", "high contrast cards for baby", "black and white cards for newborn", "tummy time banner", "tummy time", "newborn visual development"]
  },
  {
    id: "orbi-ball-teether",
    name: "Orbi Ball Silicone Sensory Teether",
    price: "₹599",
    url: "https://nubokind.com/products/orbi-ball-silicone-sensory-teether?variant=45124539514995",
    image: "https://res.cloudinary.com/dgqcdiyad/image/upload/v1786383130/orbi_ball_yellow_vd4lqf.jpg",
    bestFor: "teething, sensory exploration, textures, grasping and oral motor development",
    keywords: ["sensory teether", "teether ball", "silicone teether", "sensory toys for babies", "teether for 5 month baby", "textured teether", "best teether for babies"]
  },
  {
    id: "sensory-play-mat",
    name: "Sensory Baby Play Mat",
    price: "₹999",
    url: "https://nubokind.com/collections/newborn-essentials/products/sensory-baby-play-mat-for-0-18-months-baby",
    image: "https://res.cloudinary.com/dgqcdiyad/image/upload/v1791794886/amazonthumbnail_vq7snc.png",
    bestFor: "tummy time, floor play, sensory play, motor development (rolling, reaching, crawling), babies 0-18 months",
    keywords: ["baby play mat", "sensory play mat", "play mat for tummy time", "tummy time mat", "tummy time toys", "play gym for babies", "sensory play for babies", "toys for newborn to 6 months"]
  },
  {
    id: "chanting-ganesha",
    name: "Chanting Baby Ganesha Toy",
    price: "₹999",
    url: "https://nubokind.com/collections/newborn-essentials/products/chanting-baby-ganesha",
    image: "https://res.cloudinary.com/dgqcdiyad/image/upload/v1791794873/ganeshaamazonthumbnail_ayiibb.png",
    bestFor: "sensory development, auditory stimulation, soothing and calming routines, sleep and bedtime, introducing Indian culture and traditions, festive and newborn gifts",
    keywords: ["baby ganesha toy", "chanting ganesha toy", "musical toys for babies", "sensory development", "soothing toys for babies", "baby sleep toys", "indian culture toys for babies", "newborn gifts india"]
  }
];

export default products;
