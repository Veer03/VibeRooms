import {
  extractVideoId,
  resolveSongFromLink as resolveYouTubeLink,
  YouTubeError,
  type ResolvedSong,
} from './youtube.js';
import { resolveSongFromQuery as resolveYouTubeQuery } from './youtubeSearch.js';
import { isAudiusLink, resolveAudiusFromLink, resolveSongFromAudius } from './audius.js';
import {
  isJamendoLink,
  jamendoEnabled,
  resolveJamendoFromLink,
  resolveSongFromJamendo,
} from './jamendo.js';

/**
 * Resolve a free-text query. YouTube is preferred; if it is unconfigured, over
 * quota, or has no playable match, Audius and then Jamendo (when configured)
 * are tried next.
 */
export async function resolveSongFromQueryWithFallback(query: string): Promise<ResolvedSong> {
  try {
    return await resolveYouTubeQuery(query);
  } catch (youtubeError) {
    try {
      return await resolveSongFromAudius(query);
    } catch {
      if (jamendoEnabled()) {
        try {
          return await resolveSongFromJamendo(query);
        } catch {
          // Fall through and report the original YouTube error.
        }
      }
      throw youtubeError;
    }
  }
}

/** Resolve a pasted link from any supported source. */
export async function resolveSongFromLinkWithFallback(link: string): Promise<ResolvedSong> {
  if (extractVideoId(link)) {
    return resolveYouTubeLink(link);
  }
  if (isAudiusLink(link)) {
    return resolveAudiusFromLink(link);
  }
  if (isJamendoLink(link)) {
    return resolveJamendoFromLink(link);
  }
  throw new YouTubeError('That does not look like a YouTube, Audius, or Jamendo link.', 'invalid_url');
}
