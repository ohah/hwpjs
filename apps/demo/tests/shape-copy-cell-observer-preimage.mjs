import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { verifyCellOwnerInputs } from '../../../tools/shape-copy-cell-input-validation.mjs';
const pins = JSON.parse(await readFile(process.env.HWPJS_CELL_OWNER_INPUTS, 'utf8'));
await verifyCellOwnerInputs(pins);
const { observeTableCellAppearance } = await import(pathToFileURL(pins.strictPreimage.path));
// The frozen copy still asks whether the profile was verified; the colors it reads are the same.
const mapProfiles = (value, change) => {
  if (Array.isArray(value)) return value.map((entry) => mapProfiles(entry, change));
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      key === 'source_color_profile' && entry ? change(entry) : mapProfiles(entry, change),
    ]),
  );
};
export const strictObserve = (content, target) =>
  mapProfiles(
    observeTableCellAppearance(
      mapProfiles(content, (profile) => ({ ...profile, verified: true })),
      target,
    ),
    ({ id, encoding }) => ({ id, encoding }),
  );
