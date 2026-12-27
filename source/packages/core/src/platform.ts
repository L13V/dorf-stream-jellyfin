// Everything the core needs from the device it runs on. The web app supplies a browser version;
// a phone or TV app supplies its own and reuses the rest of this package unchanged.
export type FormFactor = 'web' | 'phone' | 'tv';
export interface KeyValueStore { get(key: string): string | null; set(key: string, value: string): void; remove(key: string): void }
export interface Platform {
  formFactor: FormFactor;
  clientName: string;
  clientVersion: string;
  deviceName: string;
  deviceId: string;
  store: KeyValueStore;
  /** Jellyfin DeviceProfile describing what this device can play without converting. */
  deviceProfile(maxBitrate: number): unknown;
}
