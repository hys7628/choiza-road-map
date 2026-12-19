// 비밀이 아닌 수집 설정. 바뀌면 CLAUDE.md "데이터 출처의 실제 모습"도 고칠 것.

export type YoutubeSource = {
  label: string;
  channelId: string;
  /** 이 채널의 재생목록 중 수집할 것. 없으면 전부 */
  playlistFilter?: RegExp;
  /** 업로드 목록도 읽을지 (재생목록에 안 묶인 쇼츠 등) */
  includeUploads: boolean;
};

export const YOUTUBE_SOURCES: YoutubeSource[] = [
  {
    label: '최자로드',
    channelId: 'UCYdUe6y0F8TQS6siNVS7QMw', // @choizaroad_official
    includeUploads: true,
  },
  {
    // 시즌1~9 본편의 원래 채널 (옛 더밥스튜디오). 영상이 2천 개가 넘어 최자로드 재생목록만 읽는다
    label: '라꼰즈',
    channelId: 'UCgiO7Kxib0SZEG0DoeuBkdQ',
    playlistFilter: /최자로드|CHOIZA\s*ROAD/i,
    includeUploads: false,
  },
];
