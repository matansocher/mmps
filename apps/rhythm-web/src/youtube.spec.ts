import { describe, expect, test } from 'vitest';
import { youtubeId } from '../youtube';

describe('YouTube song import', () => {
  test.each([
    'https://www.youtube.com/watch?v=aB_cD-12345&list=playlist&t=32',
    'https://youtu.be/aB_cD-12345?si=share',
    'https://music.youtube.com/watch?v=aB_cD-12345',
    'https://m.youtube.com/shorts/aB_cD-12345',
    'https://youtube.com/embed/aB_cD-12345',
  ])('uses a single stable video ID for %s', (url) => {
    expect(youtubeId(url)).toEqual('aB_cD-12345');
  });
  test.each([
    'not a URL',
    'https://www.youtube.com/playlist?list=aB_cD-12345',
    'https://youtube.com.example.org/watch?v=aB_cD-12345',
    'https://youtu.be/aB_cD-12345/extra',
    'https://youtube.com/watch?v=short',
    'file:///aB_cD-12345',
  ])('rejects unsupported links: %s', (url) => {
    expect(youtubeId(url)).toBeUndefined();
  });
});
