// サーバーとBGMの付け外しはここだけ
//   SURVEY_API を '' にすると、結果画面のアンケートが出ず、ファイルを置くだけのゲームになる
export const SURVEY_API = ''; // 付けるときは '/api/survey'（handover の functions を一緒に置く）
// BGM のファイル。'' にすると鳴らさない
export const BGM = 'se/bgm_main.mp3';
// 結果画面のリンク（福祉の里の採用サイトに載っているもの。変わったらここだけ直す。'' にするとボタンが出ない）
export const RECRUIT_URL = 'https://www.fukushinosato-recruit.com/';
export const LINKS = {
  vr: 'https://store.hacosco.com/movies/7b31a3e4-ca9c-4f3f-b638-c6dd55903132?token=0c0b88d08fddbbd5cf2882e283512174', // VR会社見学（採用サイトのトップから）
  contact: 'https://www.fukushinosato-recruit.com/contact/', // お問い合わせ・エントリー
  sns: [
    { name: 'Instagram', url: 'https://www.instagram.com/_fukushinosato/' },
    { name: 'X', url: 'https://twitter.com/_fukushinosato' },
    { name: 'YouTube', url: 'https://www.youtube.com/channel/UCICqpLQRnEjGIIMWMRJJwCQ' },
    { name: 'Facebook', url: 'https://www.facebook.com/%E6%A0%AA%E5%BC%8F%E4%BC%9A%E7%A4%BE-%E7%A6%8F%E7%A5%89%E3%81%AE%E9%87%8C-350992715025234/' },
  ],
};
