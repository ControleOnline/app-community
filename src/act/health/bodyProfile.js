import AsyncStorage from '@react-native-async-storage/async-storage';
import {isValidProfile} from './bia';
import {currentPersonId, fetchPerson} from './healthApi';

// Height, sex and birth date used to estimate the composition. Kept on the phone, per person;
// the height also goes to the API as a measurement.
const keyOf = personId => `act-health-body:${personId}`;

export const readBodyProfile = async (personId = currentPersonId()) => {
  try {
    return JSON.parse((await AsyncStorage.getItem(keyOf(personId))) || 'null');
  } catch {
    return null;
  }
};

/** "170", "1,70" or "1.70" -> 170. */
export const parseHeightCm = text => {
  const value = Number(String(text || '').trim().replace(',', '.'));
  if (!Number.isFinite(value)) return null;
  const cm = Math.round(value < 3 ? value * 100 : value);
  return cm >= 100 && cm <= 230 ? cm : null;
};

export const saveBodyProfile = async ({heightCm, sex}) => {
  const personId = currentPersonId();
  if (!personId || !isValidProfile({heightCm, sex})) throw new Error('invalid_profile');
  const previous = await readBodyProfile(personId);
  // The birth date comes from the registration; without it only the muscle estimate is left out.
  const birthDate = await fetchPerson()
    .then(({person}) => person?.foundationDate || null)
    .catch(() => previous?.birthDate || null);
  const profile = {heightCm, sex, birthDate};
  await AsyncStorage.setItem(keyOf(personId), JSON.stringify(profile));
  return profile;
};
