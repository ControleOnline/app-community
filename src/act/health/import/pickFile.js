import * as DocumentPicker from 'expo-document-picker';
import {File} from 'expo-file-system';
import {MAX_FILE_BYTES} from './spreadsheet';

const tooBig = () => Object.assign(new Error('too_big'), {code: 'too_big'});

/** Reads a copy made for On Act and deletes it: health data does not stay in the cache. */
export const readCopy = async ({uri, size}) => {
  const file = new File(uri);
  try {
    if ((size ?? file.size) > MAX_FILE_BYTES) throw tooBig();
    return await file.bytes();
  } finally {
    try {
      file.delete();
    } catch {
      // The system clears the cache by itself.
    }
  }
};

/** Bytes of the file chosen by the person; null when they give up. Any type: phones name .xls in many ways. */
export const pickFile = async () => {
  const {canceled, assets} = await DocumentPicker.getDocumentAsync({type: '*/*', copyToCacheDirectory: true, multiple: false});
  const asset = canceled ? null : assets?.[0];
  if (!asset) return null;
  if (asset.file) {
    if (asset.file.size > MAX_FILE_BYTES) throw tooBig();
    return new Uint8Array(await asset.file.arrayBuffer());
  }
  return readCopy(asset);
};
