/**
 * Labs switch: on in development, off in the production build. While off, Labs shows "Coming soon" and neither
 * the popup nor the API call can be reached. To release Labs, set this to true.
 */
export const LABS_ENABLED: boolean = import.meta.env.DEV;
