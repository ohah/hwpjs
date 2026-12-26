/**
 * The reader of table backgrounds also gives the pictures of bullets. No element has a number this
 * high, so what is above it names the bullet of an HWPX file or the binary data of an HWP file.
 */
const FIRST_BULLET_PICTURE = 0xf0000000;
const last = 0x0ffffffe;

/** The number that asks for the picture of a bullet, or null when there is none. */
export const bulletPictureNode = (id) =>
  Number.isInteger(id) && id >= 0 && id <= last ? FIRST_BULLET_PICTURE + id : null;

/** What a number names, or null when it is that of an element or of the page. */
export const bulletPictureId = (node) =>
  node >= FIRST_BULLET_PICTURE && node <= FIRST_BULLET_PICTURE + last
    ? node - FIRST_BULLET_PICTURE
    : null;
