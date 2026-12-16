/**
 * Curated starter songs for the launch genres. We keep canonical artist/title
 * pairs rather than hard-coded video ids: on demand we resolve them through the
 * official YouTube search API, so we never ship stale or wrong video ids.
 */
export type SeedSong = {
  artist: string;
  title: string;
  genre: string;
  language: string;
};

export const SEED_CATALOG: SeedSong[] = [
  // Punjabi
  { artist: 'Sidhu Moose Wala', title: '295', genre: 'Punjabi', language: 'Punjabi' },
  { artist: 'Diljit Dosanjh', title: 'Lover', genre: 'Punjabi', language: 'Punjabi' },
  { artist: 'AP Dhillon', title: 'Excuses', genre: 'Punjabi', language: 'Punjabi' },
  { artist: 'Karan Aujla', title: 'Mexico', genre: 'Punjabi', language: 'Punjabi' },
  { artist: 'Shubh', title: 'Cheques', genre: 'Punjabi', language: 'Punjabi' },
  { artist: 'B Praak', title: 'Filhall', genre: 'Punjabi', language: 'Punjabi' },
  { artist: 'Jass Manak', title: 'Prada', genre: 'Punjabi', language: 'Punjabi' },
  { artist: 'Amrit Maan', title: 'Bamb Aag', genre: 'Punjabi', language: 'Punjabi' },

  // Bollywood
  { artist: 'Arijit Singh', title: 'Kesariya', genre: 'Bollywood', language: 'Hindi' },
  { artist: 'Arijit Singh', title: 'Tum Hi Ho', genre: 'Bollywood', language: 'Hindi' },
  { artist: 'Shreya Ghoshal', title: 'Sun Raha Hai', genre: 'Bollywood', language: 'Hindi' },
  { artist: 'Neha Kakkar', title: 'Dilbar', genre: 'Bollywood', language: 'Hindi' },
  { artist: 'Atif Aslam', title: 'Pehli Nazar Mein', genre: 'Bollywood', language: 'Hindi' },
  { artist: 'Sonu Nigam', title: 'Kal Ho Naa Ho', genre: 'Bollywood', language: 'Hindi' },
  { artist: 'Pritam', title: 'Illahi', genre: 'Bollywood', language: 'Hindi' },
  { artist: 'Badshah', title: 'Genda Phool', genre: 'Bollywood', language: 'Hindi' },

  // Hindi pop / indie
  { artist: 'Prateek Kuhad', title: 'cold/mess', genre: 'Hindi Pop', language: 'Hindi' },
  { artist: 'Anuv Jain', title: 'Husn', genre: 'Hindi Pop', language: 'Hindi' },
  { artist: 'Ritviz', title: 'Udd Gaye', genre: 'Hindi Pop', language: 'Hindi' },
  { artist: 'Dhvani Bhanushali', title: 'Vaaste', genre: 'Hindi Pop', language: 'Hindi' },
  { artist: 'Arjun Kanungo', title: 'Baarishein', genre: 'Hindi Pop', language: 'Hindi' },
  { artist: 'Darshan Raval', title: 'Tera Zikr', genre: 'Hindi Pop', language: 'Hindi' },
  { artist: 'Jubin Nautiyal', title: 'Lut Gaye', genre: 'Hindi Pop', language: 'Hindi' },
  { artist: 'Zaeden', title: 'Kya Karoon', genre: 'Hindi Pop', language: 'Hindi' },

  // English pop
  { artist: 'The Weeknd', title: 'Blinding Lights', genre: 'English Pop', language: 'English' },
  { artist: 'Dua Lipa', title: 'Levitating', genre: 'English Pop', language: 'English' },
  { artist: 'Ed Sheeran', title: 'Shape of You', genre: 'English Pop', language: 'English' },
  { artist: 'Taylor Swift', title: 'Anti-Hero', genre: 'English Pop', language: 'English' },
  { artist: 'Harry Styles', title: 'As It Was', genre: 'English Pop', language: 'English' },
  { artist: 'Billie Eilish', title: 'bad guy', genre: 'English Pop', language: 'English' },
  { artist: 'Bruno Mars', title: 'Just the Way You Are', genre: 'English Pop', language: 'English' },
  { artist: 'Olivia Rodrigo', title: 'drivers license', genre: 'English Pop', language: 'English' },

  // Lo-fi
  { artist: 'Idealism', title: 'Snowman', genre: 'Lo-fi', language: 'Instrumental' },
  { artist: 'Jinsang', title: 'Affection', genre: 'Lo-fi', language: 'Instrumental' },
  { artist: 'Nujabes', title: 'Feather', genre: 'Lo-fi', language: 'Instrumental' },
  { artist: 'eevee', title: 'drifting', genre: 'Lo-fi', language: 'Instrumental' },
  { artist: 'Saib', title: 'Smooth', genre: 'Lo-fi', language: 'Instrumental' },
  { artist: 'Potsu', title: 'just friends', genre: 'Lo-fi', language: 'Instrumental' },
  { artist: 'Kupla', title: 'Sleepy', genre: 'Lo-fi', language: 'Instrumental' },
  { artist: 'Philanthrope', title: 'Vibe', genre: 'Lo-fi', language: 'Instrumental' },

  // Hip hop
  { artist: 'Kendrick Lamar', title: 'HUMBLE.', genre: 'Hip Hop', language: 'English' },
  { artist: 'Drake', title: "God's Plan", genre: 'Hip Hop', language: 'English' },
  { artist: 'J. Cole', title: 'No Role Modelz', genre: 'Hip Hop', language: 'English' },
  { artist: 'Kanye West', title: 'Stronger', genre: 'Hip Hop', language: 'English' },
  { artist: 'Travis Scott', title: 'SICKO MODE', genre: 'Hip Hop', language: 'English' },
  { artist: '50 Cent', title: 'In Da Club', genre: 'Hip Hop', language: 'English' },
  { artist: 'Eminem', title: 'Lose Yourself', genre: 'Hip Hop', language: 'English' },
  { artist: 'Post Malone', title: 'rockstar', genre: 'Hip Hop', language: 'English' },
];

export function seedQuery(song: SeedSong): string {
  return `${song.artist} ${song.title}`;
}
