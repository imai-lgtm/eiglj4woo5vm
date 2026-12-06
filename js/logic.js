// ぬくもり号、出発！（福祉の里 訪問入浴の体験ゲーム）：ゲームのルール
// 画面を描く処理は main.js と three/*.js。ここはブラウザなしの Node でも動く（tools/check.mjs が何百回も自動で回す）
// 時間は advance(dt) で一定の刻み（1/60秒）ずつ進める。どの場面も、遊ぶ人が操作しないと進まない
// 言葉と数字の出典は「調査メモ.md」。（事実）＝会社の資料、（一般）＝訪問入浴の一般的なやり方、（演出）＝ゲーム用

export const WASH_SHAPE = { n: 2.4, face: { x: 0.03, y: 0.22, rx: 0.37, ry: 0.47 } }; // 髪の形（頭の四角の中。n：外の形の角の丸さ、face：顔の楕円）
export const CONFIG = {
  step: 1 / 60,
  lock: 0.35, // 場面が切りかわってから、この秒数は押しても進まない（読む前に飛ばさない）
  // 積み込み：今日のチェック表（2軒分）。タオルは件数分の枚数を数える
  load: {
    need: { tub: 1, hose: 1, sheet: 1, bp: 1, thermo: 1, shampoo: 1, bath: 2, face: 2 },
    shelf: ['tub', 'hose', 'sheet', 'bp', 'bath', 'face', 'thermo', 'shampoo', 'box', 'bucket', 'chair', 'bottle'],
    wrong: ['box', 'bucket', 'chair', 'bottle'],
    hintAfter: 2, // まちがいがこの回数になると、先輩が次に積む物を光らせる
    par: 22, // この秒数より早いと「段取り」の点が満点
  },
  // 運び込み（3D）：浴槽の長さ・幅（m）。家の形は CARRY_MAP
  carry: { L: 1.5, W: 0.62, speed: 0.9, stepY: 1.6, turnY: 4.85, liftGood: 0.25, par: 26, ringSpeed: 0.55, ringWide: 1.5 }, // 道は先輩がリード（指を置くと進む）。段差・角・置く所の3回、せーので息を合わせる
  // 準備（3D）
  setup: { sheetNeed: 1.0, hoseTol: 0.55, temp: { min: 36, max: 42, want: 38 }, par: 30 },
  // 髪を洗う：泡のマス目（頭の形の中）。この割合をこえたら「流す」
  wash: { cols: 18, rows: 16, doneRate: 0.85, voiceAt: 0.55, hintAt: 3 }, // hintAt：肌のチェックで、この秒数たつと看護師さんが場所を教える
  // ホース巻き：指で円を描いた回数（1周＝2π）。巻ききるまでの周回数
  hose: { turns: 8, par: 9, best: 5.5, slow: 3.5, fast: 12, tangleAfter: 0.4, tangleSec: 1.2 }, // 指の回る速さ（ラジアン/秒）：slow〜fast がちょうどいい。fast をこえ続けるとからまる
  // 清拭：うでのマス目
  wipe: { cols: 16, rows: 8, doneRate: 0.8, dryRate: 0.75 }, // doneRate：温かいタオルで拭く割合、dryRate：乾いたタオルでふき取る割合
  // 点数（バッジ「声かけ」「気づき」「段取り」はそれぞれ 0〜3 の星）
  readSec: 0.15, // 1文字を読む時間の目安（長さの見積もり）
};

// 遊び方の説明（先輩のひとこと）。画面の下の会話の枠に出す
export const GUIDE = {
  memo: { who: 'sato', text: 'お風呂で特に気をつけることを、\nタップして覚えよう。全部で3つ。' },
  memoDone: { who: 'sato', text: 'ばっちり！覚えたことは、\nあとで車の中でも確かめるよ。' },
  load: { who: 'sato', text: 'チェック表を見て、棚から車に積もう。\nタオルは2軒分、枚数を数えてね。' },
  loadDone: { who: 'sato', text: '積み忘れると、お宅でお風呂に入れない。\nだから毎朝、表で確かめるんだ。' },
  carry: { who: 'sato', text: '前はぼくが持って、道を案内するね。\n画面に指を置いている間、進むよ。\n段差や角では、声を合わせよう。' },
  carryAssist: { who: 'sato', text: 'ぼくが引っぱるよ。\n指を置いたまま、ついてきて。' },
  carryStep: { who: 'sato', text: '段差だよ。2人で同時に上げよう。\n輪が重なったら「せーの」！' },
  carryDone: { who: 'sato', text: 'ありがとう、ばっちり！\n家も浴槽も、傷つけずに運べたね。' },
  sheet: { who: 'sato', text: 'まずは防水シート。はしは押さえてるね。\n巻いたシートを、手前に転がして広げて！\n画面を下へなぞってね。' },
  tub: { who: 'sato', text: '浴槽はシートの上、ベッドの横に。\n置く所をタップしよう。' },
  hose: { who: 'sato', text: 'ホースを洗面所の蛇口まで、\n光る道を指でなぞってつなごう。' },
  temp: { who: 'yama', text: 'お湯の温度を合わせよう。\n田中さんの好みは、何℃だったかな？' },
  setupDone: { who: 'yama', text: '38℃、田中さんの好みどおり。\n準備ができたね。' },
  wash: { who: 'sato', text: '画面をなぞって、泡で洗おう。\n肌の様子も、よく見てね。' },
  washCheck: { who: 'yama', text: '流す前に、肌もチェック。\nいつもと違う所があったら\nタップしてね。' },
  washHint: { who: 'yama', text: '耳のまわりを、よく見てみて。' },
  spot: { who: 'yama', text: 'よく気づいたね！耳のうしろが赤い。\n肌の変化は、早く気づくのが大事。\n記録して、次のチームに伝えよう。' },
  rinse: { who: 'sato', text: 'ていねいに洗えたね。\nシャワーで流そう。' },
  hoseWind: { who: 'sato', text: '時計回りに、指で円を描いて巻こう！\n速すぎるとからまるよ。\nメーターの緑をキープ！' },
  hoseReverse: { who: 'sato', text: 'あれ、反対向きだと巻けないよ。\n輪の矢印の向き（時計回り）に\n回してね。' },
  hoseTangle: { who: 'sato', text: 'あっ、からまった！\n少しゆっくり、同じ速さで回そう。' },
  hoseDone: { who: 'sato', text: '速い！ホース巻きは、慣れるほど\nきれいに速くなるんだ。' },
  wipe: { who: 'yama', text: '温かいタオルで、腕を拭こう。\n手先から肩の方へなぞってね。' },
  wipeTip: { who: 'yama', text: '手先から肩へ、心臓の方へ拭くと\n血のめぐりが良くなるよ。' },
  wipeSwap: { who: 'yama', text: 'よく拭けたね！\nつぎは、タオルを乾いたものに替えよう。' },
  wipeDry: { who: 'yama', text: '乾いたタオルで、水気をふき取ろう。\nぬれたままだと、体が冷えてしまうよ。' },
  wipeDone: { who: 'suzuki', text: 'あったかい……気持ちいいわ。\n来てくれて、ありがとうね。' },
  record: { who: 'yama', text: '次のケアに関わる「いつもと違うこと」を\n2つ選んで、次のチームに伝えよう。' },
  recordDone: { who: 'yama', text: '記録は、次のチームへのバトン。\n気づいたことが、次のケアを助けるの。' },
};

// 人と顔：顔の絵は img/faces.webp（4×4の16こ。上2段＝1枚目、下2段＝表情ちがい）の番号
// f：その行の表情（なければ smile）
export const WHO = {
  sato: { name: '先輩 佐藤さん', role: 'オペレーター（運転・機材）', faces: { smile: 0, teach: 1, worry: 8, wow: 9 } },
  yama: { name: '看護師 山本さん', role: 'ナース', faces: { smile: 2, serious: 3, worry: 10, praise: 11 } },
  tanaka: { name: '田中さん', faces: { smile: 4, relax: 12 } },
  fumi: { name: '奥様 ふみ子さん', faces: { tears: 5, smile: 13 } },
  suzuki: { name: '鈴木さん', faces: { smile: 6, sad: 14 } },
  yumi: { name: '娘さん 由美さん', faces: { smile: 7, worry: 15 } },
};
export const faceOf = (who, f) => { const w = WHO[who]; if (!w) return -1; return w.faces[f] ?? Object.values(w.faces)[0]; };

// 朝のタブレットのメモ（key＝お風呂で特に気をつけること）
export const MEMO = [
  { id: 'tanaka', title: '1軒目　田中さん（80代）', items: [
    { id: 't_bed', text: '一日の多くをベッドで過ごしている' },
    { id: 't_temp', text: 'お湯はぬるめ（38℃）が好き', key: true },
    { id: 't_wife', text: '奥様が毎日介護している' },
    { id: 't_shoulder', text: '右肩が痛い。着替えはゆっくり', key: true },
    { id: 't_baseball', text: '好きな話題：プロ野球' },
  ] },
  { id: 'suzuki', title: '2軒目　鈴木さん（70代）', items: [
    { id: 's_talk', text: 'おしゃべりが大好き' },
    { id: 's_fever', text: '前回、少し熱っぽかった', key: true },
    { id: 's_daughter', text: '娘さんと2人暮らし' },
  ] },
];
export const MEMO_KEYS = MEMO.flatMap((c) => c.items.filter((i) => i.key).map((i) => i.id));

// 積み込みの道具（sheet＝img/items.webp の番号）
export const ITEMS = {
  tub: { name: '浴槽', sheet: 0 }, hose: { name: 'ホース', sheet: 1 }, sheet: { name: '防水シート', sheet: 2 }, bp: { name: '血圧計', sheet: 3 },
  bath: { name: 'バスタオル', sheet: 4 }, face: { name: 'フェイスタオル', sheet: 5 }, thermo: { name: '体温計', sheet: 6 }, shampoo: { name: 'シャンプー', sheet: 7 },
  box: { name: '段ボール箱', sheet: 8 }, bucket: { name: '掃除用バケツ', sheet: 9 }, chair: { name: '車いす', sheet: 10 }, bottle: { name: '水筒', sheet: 11 },
};

// 会社のホントのこと（会話で出たら「ピコン」とカードで出す。結果画面にも並べる）。出典は 調査メモ.md
export const FACTS = {
  team: { title: '3人1組で訪問', text: '看護師1人と介護スタッフ2人のチーム。新人は先輩の横で仕事を覚えます。' },
  license: { title: '資格は無料で取れる', text: '入社6か月後から、資格の研修を無料・勤務時間内に受けられます。' },
  nurse: { title: '奨学金で准看護師に', text: '会社の准看護学校の奨学金制度で、准看護師になった先輩もいます。' },
  nolift: { title: '持ち上げない介護', text: 'スライディングシートなどを使う「ノーリフト」で、体への負担を減らします。' },
  career: { title: 'キャリアアップの道', text: 'キャリアの例：訪問入浴（1〜3年目）→主任（5年目）→係長（10年目）。' },
  record: { title: '記録はタブレットで', text: '専用のタブレットで記録して、チームで様子を伝え合います。' },
};

// ---------------- 場面の流れ ----------------
// type: title／intro／talk（会話。choice があれば選ぶ）／memo／load／carry／setup／wash／hose／wipe／record／result
// bg: 絵の名前（img/bg/〇〇.webp）。clock: 画面の上の時計
// 会話の text は1回3行まで。選択肢の並びは毎回まぜる（正解の位置が片寄らない）
export const SCENES = [
  { id: 'title', type: 'title', bg: 'title' },
  { id: 'intro', type: 'intro', bg: 'title' },
  { id: 'morning', type: 'talk', bg: 'office_morning', clock: '8:30', place: '営業所', lines: [
    { who: 'sato', text: 'おはよう！今日から一緒に回る佐藤です。\n入浴車の運転と、道具の係だよ。' },
    { who: 'yama', text: '看護師の山本です。訪問入浴は、\nこの3人1組でお宅に伺うの。', fact: 'team' },
    { who: 'sato', f: 'teach', text: '今日は2軒。まずはタブレットで\nお二人のことを確かめよう。' },
  ] },
  { id: 'memo', type: 'memo', bg: 'office_morning', clock: '8:35', place: '営業所' },
  { id: 'load', type: 'load', bg: 'load_bg', clock: '8:45', place: '営業所の車庫' },
  { id: 'van', type: 'talk', bg: 'van_inside', clock: '9:10', place: '入浴車の中', move: ['営業所', '1軒目　田中さん'], lines: [
    { who: 'sato', text: '移動中に、気をつけることを確かめよう。' },
    { who: 'yama', f: 'serious', text: '1軒目の田中さん。\nお湯の温度は、どうするんだっけ？',
      choice: [
        { text: 'ぬるめの38℃にする', good: 'voice', reply: { who: 'yama', f: 'praise', text: 'そのとおり！\n好みに合わせると、ゆったり入れるね。' } },
        { text: '熱めの42℃にする', reply: { who: 'yama', f: 'serious', text: '田中さんは「ぬるめの38℃」が好き。\n好みは人によって違うんだ。' } },
        { text: '温度は特に気にしない', reply: { who: 'yama', f: 'serious', text: '田中さんは「ぬるめの38℃」が好き。\n朝のメモに書いてあったよ。' } },
      ] },
    { who: 'sato', f: 'teach', text: '右肩が痛いから、着替えはゆっくりね。' },
  ] },
  { id: 'tanaka', type: 'talk', bg: 'tanaka_bed', clock: '9:30', place: '1軒目　田中さんのお宅', lines: [
    { who: 'fumi', f: 'smile', text: 'いらっしゃい、待ってたのよ。\nこの人、朝からそわそわしてて。' },
    { who: 'sato', f: 'teach', text: '田中さんに、ごあいさつしてみよう。',
      choice: [
        { text: '「田中さん、おはようございます。\n今日からお世話になります」', good: 'voice', reply: { who: 'tanaka', text: 'おお、新しい人かい。\nよろしく頼むよ。' } },
        { text: '「おじゃましまーす」', reply: { who: 'sato', f: 'teach', text: '名前を呼んで、目を見てあいさつすると\n安心してもらえるよ。' } },
        { text: '（黙って準備を始める）', reply: { who: 'sato', f: 'teach', text: 'まずは田中さんの名前を呼んで\nあいさつしよう。安心してもらえるからね。' } },
      ] },
    { who: 'yama', f: 'serious', text: '体温も血圧も大丈夫。\n今日はお湯に入れますね。' },
    { who: 'sato', text: '入れるかどうかは、看護師さんが決めるんだ。\nさあ、2人で浴槽を運ぶよ！' },
  ] },
  { id: 'carry', type: 'carry', clock: '9:38', place: '1軒目　田中さんのお宅' },
  { id: 'setup', type: 'setup', clock: '9:45', place: '1軒目　田中さんのお宅' },
  { id: 'move', type: 'talk', bg: 'tanaka_bed', clock: '9:52', place: '1軒目　田中さんのお宅', lines: [
    { who: 'yama', text: '服を脱ぐときは、タオルをかけて\n肌が見えないようにするの。' },
    { who: 'sato', f: 'teach', text: 'ベッドから浴槽へは、声をかけ合って\n2人でゆっくり運ぶよ。' },
  ] },
  { id: 'wash', type: 'wash', bg: 'hair', clock: '9:55', place: '1軒目　田中さんのお宅' },
  { id: 'bath', type: 'talk', bg: 'bath', clock: '10:05', place: '1軒目　田中さんのお宅', lines: [
    { who: 'tanaka', f: 'relax', text: 'ああ……これが一番気持ちいいわ。\nあんた、上手だな。' },
    { who: 'fumi', f: 'tears', text: 'この人のこんな顔、久しぶり……。\n本当にありがとうねえ。', thanks: true },
    { who: 'yama', text: 'お風呂は田中さんだけじゃなく、\n毎日介護している奥様も支えているの。' },
  ] },
  { id: 'after', type: 'talk', bg: 'tanaka_bed', clock: '10:15', place: '1軒目　田中さんのお宅', lines: [
    { who: 'yama', text: 'お風呂のあとは体を拭いて、\n血圧をもう一度測るね。' },
    { who: 'sato', f: 'teach', text: 'お湯に入ると、のどがかわくんだ。\n田中さんに、何て声をかける？',
      choice: [
        { text: '「お茶を飲みましょうか。\nゆっくりで大丈夫ですよ」', good: 'voice', reply: { who: 'tanaka', text: 'ふう……生き返ったよ。\nまた来週も頼むな。' } },
        { text: '「はい、お茶です」', reply: { who: 'sato', f: 'teach', text: 'ひと言そえて、飲み終わるまで待つと\nもっと安心してもらえるよ。' } },
        { text: '（お茶を置いて、片付けに行く）', reply: { who: 'sato', f: 'teach', text: '飲めたかどうかまで見届けよう。\nお風呂のあとの水分は大事なんだ。' } },
      ] },
  ] },
  { id: 'hose', type: 'hose', bg: 'hose_bg', clock: '10:20', place: '1軒目　田中さんのお宅' },
  { id: 'lunch', type: 'talk', bg: 'lunch', clock: '12:00', place: '営業所', lines: [
    { who: 'sato', text: 'お疲れさま！お昼休みだよ。\n何か聞きたいことある？', ask: true, again: 'ほかに聞きたいこと、ある？',
      choice: [
        { text: '資格は、どうやって取るんですか？', reply: { who: 'yama', text: '入社6か月後から、資格の研修を\n無料・勤務時間内に受けられるよ。\nわたしも奨学金で准看護師になったの。', fact: 'license', fact2: 'nurse' } },
        { text: 'どうしてこの仕事を選んだんですか？', reply: { who: 'yama', text: '見学で初めて訪問入浴を見てね、\n「いつもの部屋でお風呂なんて\n魔法みたい」って思ったの。' } },
        { text: '大変なことって、ありますか？', reply: { who: 'sato', f: 'teach', text: '最初は筋肉痛になったよ。でも3人1組で、\n「持ち上げない介護」の道具もある。\n困ったらすぐ聞けるから大丈夫。', fact: 'nolift' } },
        { text: 'ありがとうございます！午後もがんばります', end: true },
      ] },
  ] },
  { id: 'van2', type: 'talk', bg: 'van_inside', clock: '13:15', place: '入浴車の中', move: ['営業所', '2軒目　鈴木さん'], lines: [
    { who: 'yama', text: '午後は2軒目、鈴木さんのお宅へ。\n着いたら、まず体温を測るね。' },
  ] },
  { id: 'suzuki', type: 'talk', bg: 'suzuki_room', clock: '13:30', place: '2軒目　鈴木さんのお宅', lines: [
    { who: 'yumi', text: '母、朝からお風呂を楽しみにしていたんです。' },
    { who: 'yama', f: 'serious', text: '37.8℃……少し熱がありますね。\n今日は、お湯につかるのはやめましょう。' },
    { who: 'suzuki', f: 'sad', text: 'ええ……楽しみにしてたのに。', memoNote: 's_fever' },
    { who: 'sato', f: 'worry', text: '鈴木さんに、声をかけてみよう。',
      choice: [
        { text: '「残念ですよね。今日は温かいタオルで\nさっぱりしましょう」', good: 'voice', reply: { who: 'suzuki', f: 'smile', text: 'そうねえ……。\nじゃあ、お願いしようかしら。' } },
        { text: '「決まりなので、仕方ないです」', reply: { who: 'sato', f: 'worry', text: '楽しみにしていた気持ちに、まず寄りそおう。\nそれから、今日できることを伝えるんだ。' } },
        { text: '「少しくらいなら、入れますよ」', reply: { who: 'yama', f: 'worry', text: '入れるかどうかは看護師が決めるの。\n無理をしないことが、鈴木さんを守るんだよ。' } },
      ] },
    { who: 'yama', text: '今日は、体を拭く「清拭（せいしき）」に\nしましょう。腕から、やさしくね。' },
  ] },
  { id: 'wipe', type: 'wipe', bg: 'wipe', clock: '13:45', place: '2軒目　鈴木さんのお宅' },
  { id: 'evening', type: 'talk', bg: 'office_evening', clock: '17:00', place: '営業所', lines: [
    { who: 'sato', text: '浴槽やホースを洗って消毒したら、\n最後に今日の記録をタブレットに。', fact: 'record' },
  ] },
  { id: 'record', type: 'record', bg: 'office_evening', clock: '17:20', place: '営業所' },
  { id: 'laterT', type: 'talk', bg: 'tanaka_bed', clock: '数か月後', place: '1軒目　田中さんのお宅', lines: [
    { who: 'tanaka', f: 'relax', text: 'おお、来たか！耳のうしろの赤みも、\nすっかり治ったよ。' },
    { who: 'fumi', f: 'smile', text: '早く気づいてくれたおかげね。\n今日もよろしくお願いします。', thanks: true },
  ] },
  { id: 'later', type: 'talk', bg: 'later', clock: '数か月後', place: '2軒目　鈴木さんのお宅', lines: [
    { who: 'suzuki', text: 'お風呂に入るようになって、\nわたし、元気になったのよ！', thanks: true },
    { who: 'yumi', text: '母が笑うと、わたしも楽になるんです。\nいつも、ありがとうございます。' },
    { who: 'sato', text: 'はじめは先輩の横で覚えて、資格を取って、\n主任や係長へ。いろんな道があるんだよ。', fact: 'career' },
  ] },
  { id: 'result', type: 'result', bg: 'title' },
];
export const IDX = Object.fromEntries(SCENES.map((s, i) => [s.id, i]));

// 夕方の記録：チームに残す（keep）か、残さないか
// 7つの中から、いつもと違うこと（次のケアに関わる変化）を2つ選ぶ
export const RECORD = [
  { id: 'r_spot', text: '田中さん：右耳のうしろが赤かった', keep: true },
  { id: 'r_shoes', text: '佐藤さん：新しいくつをはいていた', keep: false },
  { id: 'r_fever', text: '鈴木さん：37.8℃の熱で、清拭にした', keep: true },
  { id: 'r_step', text: '田中さんの家：玄関に段差（前から）', keep: false },
  { id: 'r_hose', text: '自分：ホース巻きが速くなった', keep: false },
  { id: 'r_car', text: '入浴車の中が少し暑かった', keep: false },
  { id: 'r_lunch', text: 'お昼はからあげ弁当だった', keep: false },
];
export const RECORD_PICK = 2;

// ---------------- 運び込みの家（平面。x=右、y=奥。m） ----------------
export const CARRY_MAP = {
  free: [
    { x0: -0.9, x1: 0.9, y0: -0.3, y1: 1.6, name: '玄関' },
    { x0: -0.65, x1: 0.65, y0: 1.6, y1: 6.4, name: '廊下' },
    { x0: 0.65, x1: 1.0, y0: 4.2, y1: 6.0, name: 'ふすま' },
    { x0: 1.0, x1: 4.6, y0: 3.0, y1: 6.6, name: '和室' },
  ],
  obst: [
    { x0: -0.9, x1: -0.5, y0: 0.1, y1: 1.5, name: '下駄箱' },
    { x0: -0.65, x1: -0.3, y0: 2.8, y1: 3.4, name: '電話台' },
    { x0: 3.4, x1: 4.6, y0: 3.0, y1: 5.0, name: '介護ベッド' },
    { x0: 1.0, x1: 2.2, y0: 6.15, y1: 6.6, name: 'タンス' },
  ],
  goal: { x0: 1.25, x1: 4.6, y0: 3.0, y1: 6.6 },
  start: { F: { x: 0, y: 1.3 }, R: { x: 0, y: -0.2 } },
  // 上手な人の道すじ（自動プレイとヒントの矢印に使う）
  path: [{ x: 0.15, y: 1.5 }, { x: 0.3, y: 2.6 }, { x: 0.25, y: 3.6 }, { x: 0.03, y: 5.25 }, { x: 1.4, y: 5.66 }, { x: 2.6, y: 4.7 }, { x: 2.9, y: 4.6 }],
};
const inR = (p, r) => p.x >= r.x0 && p.x <= r.x1 && p.y >= r.y0 && p.y <= r.y1;
export const isFree = (p) => CARRY_MAP.free.some((r) => inR(p, r)) && !CARRY_MAP.obst.some((r) => inR(p, r));
export function tubPoints(F, R, W = CONFIG.carry.W, n = 7) {
  const dx = F.x - R.x, dy = F.y - R.y, len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * W / 2, ny = (dx / len) * W / 2;
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n, cx = R.x + dx * t, cy = R.y + dy * t; pts.push({ x: cx + nx, y: cy + ny }, { x: cx - nx, y: cy - ny }); }
  return pts;
}
export const tubFree = (F, R) => tubPoints(F, R).every(isFree);
// ぶつかった所の名前（先輩のひとことに使う）
export function bumpName(p) {
  const o = CARRY_MAP.obst.find((r) => inR(p, r));
  return o ? o.name : 'かべ';
}

// 上手な人の運び方（浴槽の前後のはしの位置の列）。先輩の手助けに使う
export const GOLDEN = (() => {
  const CC = CONFIG.carry, path = CARRY_MAP.path, out = [];
  let F = { ...CARRY_MAP.start.F }, R = { ...CARRY_MAP.start.R }, i = 0;
  out.push({ F: { ...F }, R: { ...R } });
  for (let k = 0; k < 60 * 60; k++) {
    const p = path[i];
    if (Math.hypot(p.x - F.x, p.y - F.y) < 0.06) { if (i === path.length - 1) break; i++; continue; }
    const dx = p.x - F.x, dy = p.y - F.y, d = Math.hypot(dx, dy), m = Math.min(d, CC.speed / 60);
    const F2 = { x: F.x + (dx / d) * m, y: F.y + (dy / d) * m };
    const rx = F2.x - R.x, ry = F2.y - R.y, rl = Math.hypot(rx, ry) || 1;
    const R2 = { x: F2.x - (rx / rl) * CC.L, y: F2.y - (ry / rl) * CC.L };
    if (!tubFree(F2, R2)) break;
    F = F2; R = R2;
    if (k % 3 === 0) out.push({ F: { ...F }, R: { ...R } });
  }
  out.push({ F: { ...F }, R: { ...R } });
  return out;
})();

// ---------------- 準備（3D）の家：運び込みと同じ和室。ホースは洗面所の蛇口まで ----------------
export const SETUP_MAP = {
  sheet: { x0: 1.5, x1: 3.3, y0: 3.6, y1: 5.5 }, // 防水シートを広げる所（ベッドの横。南のはしに先輩が立てるよう、壁から少しあける）
  tubSpot: { x: 2.4, y: 4.55, ang: Math.PI / 2 }, // 浴槽を置く所
  // ホースの道すじ：浴槽 → ふすま → 廊下 → 洗面所の蛇口
  hose: [{ x: 1.75, y: 4.85 }, { x: 1.1, y: 5.1 }, { x: 0.3, y: 5.1 }, { x: 0.0, y: 5.8 }, { x: -0.35, y: 6.2 }],
  faucet: { x: -0.45, y: 6.25 },
};

// ---------------- 乱数（同じ seed なら同じ並び） ----------------
export function seededRandom(seed = 1) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------- ゲーム本体 ----------------
export function createGame({ config = CONFIG, random = Math.random } = {}) {
  const C = config;
  const state = {
    i: 0, time: 0, sceneT: 0, // 場面の番号・遊んだ時間・この場面に入ってからの時間
    started: false, finished: false,
    talk: null, // { line, choosing, reply, more }
    score: { voice: 0, voiceMax: 0, notice: 0, plan: 0, planMax: 0 },
    thanks: 0,
    memo: { found: [], miss: 0 },
    load: null, carry: null, setup: null, wash: null, hose: null, wipe: null, record: null,
    hoseTime: null, lunchPick: null, spotFound: false, log: [], marks: [], facts: [],
    events: [], // 画面に知らせる出来事（音・演出）。main.js が読んだら空にする
  };
  const ev = (type, data = {}) => state.events.push({ type, ...data });
  const scene = () => SCENES[state.i];
  const locked = () => state.sceneT < C.lock;

  function enter(i) {
    state.i = i; state.sceneT = 0;
    const s = SCENES[i];
    state.talk = null;
    if (s.type === 'talk') { state.talk = { line: 0, choosing: !!s.lines[0].choice, reply: null, more: null, picked: null, order: null }; prepLine(s.lines[0]); }
    if (s.type === 'load') state.load = { loaded: {}, miss: 0, combo: 0, maxCombo: 0, t: 0, hint: null, done: false, last: null, shelf: shelfOrder() };
    if (s.type === 'carry') state.carry = { F: { ...CARRY_MAP.start.F }, R: { ...CARRY_MAP.start.R }, bumps: 0, lifted: false, waitLift: false, cue: null, cueScore: {}, good: 0, miss: 0, liftScore: 0, ring: 0, t: 0, bumpCool: 0, done: false, lastBump: null, target: null, assist: false, pathI: 0 };
    if (s.type === 'setup') state.setup = { step: 'sheet', sheet: 0, tubPlaced: false, hoseI: 0, hoseOff: 0, temp: 41, tempOk: false, miss: 0, t: 0, done: false };
    if (s.type === 'wash') state.wash = { cells: new Set(), rate: 0, voice: null, voiceAsked: false, rinsed: false, t: 0, checkT: 0, hint: false, done: false, step: 'foam', added: [] };
    if (s.type === 'hose') state.hose = { angle: 0, last: null, t: 0, started: false, done: false, acc: 0, rate: 0, over: 0, tangle: 0, tangles: 0, combo: 0, maxCombo: 0, loopOk: true, good: 0, rev: 0, revShown: false, revs: 0 };
    if (s.type === 'wipe') state.wipe = { cells: new Set(), dry: new Set(), rate: 0, dryRate: 0, up: 0, moves: 0, lastU: null, t: 0, done: false, step: 'wipe' };
    if (s.type === 'record') state.record = { picked: {}, done: false, checked: false, order: recordOrder() };
    if (s.type === 'result') finish();
    if (s.type === 'wash') state.wash.order = shuffle(3);
    state.marks.push([s.id, state.time]); ev('scene', { id: s.id });
  }
  // 棚の並び：毎回まぜる（いらない物が1列にかたまらないように、1列に2つまで）
  const shelfOrder = () => {
    const a = C.load.shelf.slice();
    for (let k = 0; k < 30; k++) {
      for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
      let ok = true; for (let r = 0; r < a.length; r += 4) if (a.slice(r, r + 4).filter((x) => C.load.wrong.includes(x)).length > 2) ok = false;
      if (ok) break;
    }
    return a;
  };
  const shuffle = (n) => { const a = [...Array(n).keys()]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // 記録の並び：ランダム。ただし正解（チームに残すこと）が、となり合ったり、上や下にかたまったりしないように
  function recordOrder() {
    const n = RECORD.length;
    for (let k = 0; k < 60; k++) {
      const o = shuffle(n), pos = o.map((i, j) => (RECORD[i].keep ? j : -1)).filter((j) => j >= 0);
      const ok = pos.every((p, j) => j === 0 || p - pos[j - 1] >= 2) && pos.some((p) => p < n - 3) && pos.some((p) => p >= 2);
      if (ok) return o;
    }
    return shuffle(n);
  }
  // 行に入ったとき：ありがとう・会社のホントのこと（ピコン）・選択肢の並び
  function prepLine(L) {
    const T = state.talk;
    if (L.thanks) { state.thanks += 1; ev('thanks'); }
    if (L.fact) showFact(L.fact);
    T.asked = [];
    T.order = L.choice ? (L.ask ? askOrder(L, T) : shuffle(L.choice.length)) : null;
  }
  // 何度でも聞ける行の並び：まだ聞いていない質問をまぜて、1つ聞いたあとは最後に「終わる」を足す
  function askOrder(L, T) {
    const q = L.choice.map((c, i) => i).filter((i) => !L.choice[i].end && !T.asked.includes(i));
    const o = shuffle(q.length).map((j) => q[j]);
    if (T.asked.length) o.push(L.choice.findIndex((c) => c.end));
    return o;
  }
  function showFact(id) { if (!state.facts.includes(id)) { state.facts.push(id); ev('fact', { id }); } }
  function next() { if (state.i < SCENES.length - 1) enter(state.i + 1); }

  // ---------- 会話 ----------
  function talkTap() {
    const s = scene(), T = state.talk;
    if (!T || locked()) return false;
    if (T.choosing) return false; // 選ぶまで進まない
    if (T.reply && T.more) { T.reply = T.more; T.more = null; if (T.reply.fact) showFact(T.reply.fact); state.sceneT = C.lock * 0.5; return true; }
    if (T.reply) {
      T.reply = null;
      const L = s.lines[T.line];
      if (L.ask) { const o = askOrder(L, T); if (o.length > 1) { T.order = o; T.choosing = true; state.sceneT = C.lock * 0.5; return true; } }
    }
    T.line += 1; state.sceneT = C.lock * 0.5;
    if (T.line >= s.lines.length) { next(); return true; }
    const N = s.lines[T.line];
    T.choosing = !!N.choice;
    prepLine(N);
    return true;
  }
  function choose(k) {
    const s = scene(), T = state.talk;
    if (!T || !T.choosing || locked()) return false;
    const L = s.lines[T.line], c = L.choice[k];
    if (!c || (T.order && !T.order.includes(k))) return false;
    T.choosing = false; T.picked = k;
    if (c.end) { T.line += 1; state.sceneT = C.lock * 0.5; state.log.push(`${s.id}:end`); if (T.line >= s.lines.length) next(); else { const N = s.lines[T.line]; T.choosing = !!N.choice; prepLine(N); } return true; }
    if (L.ask) T.asked.push(k);
    if (L.choice.some((x) => x.good)) { state.score.voiceMax += 1; if (c.good === 'voice') { state.score.voice += 1; ev('good'); } else ev('soft'); }
    if (s.id === 'lunch') state.lunchPick = k;
    T.reply = c.reply; T.more = c.more || null;
    if (c.reply.fact) showFact(c.reply.fact);
    if (c.reply.fact2) showFact(c.reply.fact2);
    state.sceneT = C.lock * 0.5;
    state.log.push(`${s.id}:${k}`);
    return true;
  }
  // その行の「朝のメモ」に関係する気づき（鈴木さんの熱）
  function memoHit(id) { return state.memo.found.includes(id); }

  // ---------- 朝のメモ ----------
  function memoTap(id) {
    if (scene().type !== 'memo' || locked()) return false;
    const item = MEMO.flatMap((c) => c.items).find((x) => x.id === id);
    if (!item || state.memo.found.includes(id)) return false;
    if (item.key) { state.memo.found.push(id); ev('good'); if (state.memo.found.length >= MEMO_KEYS.length) ev('memoDone'); }
    else { state.memo.miss += 1; ev('soft', { id }); }
    return true;
  }
  const memoDone = () => state.memo.found.length >= MEMO_KEYS.length;
  // 2回まちがえたら、残りの★を光らせる（先輩が教えてくれる）
  const memoHint = () => (state.memo.miss >= 2 ? MEMO_KEYS.filter((k) => !state.memo.found.includes(k)) : []);
  function memoNext() {
    if (scene().type !== 'memo' || locked()) return false;
    if (!memoDone()) return false;
    const n = MEMO_KEYS.length, miss = state.memo.miss;
    state.score.notice += miss === 0 ? 1 : miss <= 2 ? 0.6 : 0.3; // 気づき（3回のうちの1つ目）
    next(); return true;
  }

  // ---------- 積み込み ----------
  const loadNeedLeft = () => Object.entries(C.load.need).filter(([k, n]) => (state.load.loaded[k] || 0) < n).map(([k]) => k);
  function loadTap(id) {
    const L = state.load;
    if (scene().type !== 'load' || !L || L.done || locked()) return false;
    const need = C.load.need[id] || 0, have = L.loaded[id] || 0;
    if (need && have < need) {
      L.loaded[id] = have + 1; L.combo += 1; L.maxCombo = Math.max(L.maxCombo, L.combo); L.last = { id, ok: true };
      ev('load', { id, combo: L.combo, count: L.loaded[id], need });
      if (!loadNeedLeft().length) { L.done = true; ev('loadDone'); }
    } else {
      L.miss += 1; L.combo = 0; L.last = { id, ok: false, why: need ? 'enough' : 'wrong' };
      ev('miss', { id, why: L.last.why });
    }
    L.hint = L.miss >= C.load.hintAfter ? loadNeedLeft()[0] : null;
    return true;
  }
  const here = (t) => scene().type === t;
  function loadNext() {
    const L = state.load;
    if (!here('load') || !L || !L.done || locked()) return false;
    const speed = Math.max(0, Math.min(1, (C.load.par * 2 - L.t) / C.load.par));
    const acc = Math.max(0, 1 - L.miss * 0.2);
    state.score.plan += 0.5 * acc + 0.5 * speed; state.score.planMax += 1;
    next(); return true;
  }

  // ---------- 運び込み（3D） ----------
  function carryAim(p) { if (state.carry) state.carry.target = p; }
  // せーの：輪が縮んでボタンに重なった時に押す。段差（持ち上げる）・角（いっしょに向きを変える）・置く所（そっと下ろす）の3回
  function carryLift() {
    const K = state.carry;
    if (!K || !K.waitLift) return false;
    const ph = K.ring; // 0→1 で輪が縮み、1でボタンにぴったり
    const sc = Math.max(0, 1 - Math.abs(ph - 1) * C.carry.ringWide); // 当たりは広め（輪がボタンに重なる前後）
    K.cueScore[K.cue] = sc; K.liftScore = Object.values(K.cueScore).reduce((a, v) => a + v, 0) / 3;
    if (sc > 0.6) K.good += 1; else { K.miss += 1; K.bumpCool = 1.0; } // ずれたら浴槽がぐらっと揺れる
    K.waitLift = false;
    if (K.cue === 'step') K.lifted = true;
    ev(sc > 0.6 ? 'liftGood' : 'lift', { score: sc, cue: K.cue });
    if (K.cue === 'down') { K.done = true; K.target = null; ev('carryDone'); }
    K.cue = null;
    return true;
  }
  const cueStart = (K, cue) => { K.waitLift = true; K.cue = cue; K.ring = 0; ev('step', { cue }); };
  // 運ぶ：先輩が前で道をリードしてくれる。指を置いている間、上手な人の運び方（GOLDEN）にそって2人で進む
  function carryStep(dt) {
    const K = state.carry;
    K.t += dt; K.bumpCool = Math.max(0, K.bumpCool - dt);
    if (K.waitLift) { K.ring += dt * C.carry.ringSpeed; if (K.ring > 1.6) K.ring = 0; return; }
    if (K.done || !K.target) return;
    leadStep(K, dt);
  }
  function leadStep(K, dt) {
    const g = GOLDEN[Math.min(K.pathI, GOLDEN.length - 1)];
    if (!K.lifted && g.F.y > C.carry.stepY - 0.12) { cueStart(K, 'step'); return; }
    if (!('turn' in K.cueScore) && K.F.y > C.carry.turnY) { cueStart(K, 'turn'); return; }
    const m = C.carry.speed * dt;
    const mv = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); return d <= m ? { x: b.x, y: b.y } : { x: a.x + (dx / d) * m, y: a.y + (dy / d) * m }; };
    K.F = mv(K.F, g.F); K.R = mv(K.R, g.R);
    if (Math.hypot(g.F.x - K.F.x, g.F.y - K.F.y) + Math.hypot(g.R.x - K.R.x, g.R.y - K.R.y) < 0.02 && K.pathI < GOLDEN.length - 1) K.pathI++;
    const atEnd = K.pathI >= GOLDEN.length - 1 && Math.hypot(g.F.x - K.F.x, g.F.y - K.F.y) < 0.02;
    if (atEnd || tubPoints(K.F, K.R).every((p) => inR(p, CARRY_MAP.goal))) { K.target = null; cueStart(K, 'down'); }
  }
  function carryNext() {
    const K = state.carry;
    if (!here('carry') || !K || !K.done) return false;
    const speed = Math.max(0, Math.min(1, (C.carry.par * 2 - K.t) / C.carry.par));
    const clean = K.good / 3;
    state.score.plan += 0.4 * clean + 0.3 * speed + 0.3 * K.liftScore; state.score.planMax += 1;
    next(); return true;
  }

  // ---------- 準備（3D） ----------
  // シートを広げる：指でなぞった長さ（m）を足していく
  function setupSheet(amount) {
    const S = state.setup;
    if (!S || S.step !== 'sheet' || locked()) return false;
    S.sheet = Math.min(C.setup.sheetNeed, S.sheet + Math.max(0, amount));
    if (S.sheet >= C.setup.sheetNeed) { S.step = 'tub'; ev('sheetDone'); }
    return true;
  }
  // 浴槽を置く：押した所がシートの上ならOK
  function setupPlace(p) {
    const S = state.setup;
    if (!S || S.step !== 'tub') return false;
    const r = SETUP_MAP.sheet;
    if (p && p.x > r.x0 && p.x < r.x1 && p.y > r.y0 && p.y < r.y1) { S.tubPlaced = true; S.step = 'hose'; ev('tubPlaced'); return true; }
    S.miss += 1; ev('miss', { why: 'place' }); return false;
  }
  // ホースをなぞる：次の点に指が近づいたら進む。道から大きくはずれても止まらない（先輩が道を光らせる）
  function setupHose(p) {
    const S = state.setup;
    if (!S || S.step !== 'hose' || !p) return false;
    const pts = SETUP_MAP.hose, nx = pts[S.hoseI + 1];
    if (!nx) return false;
    const d = Math.hypot(p.x - nx.x, p.y - nx.y);
    if (d < C.setup.hoseTol) {
      S.hoseI += 1; ev('hosePoint', { i: S.hoseI });
      if (S.hoseI >= pts.length - 1) { S.step = 'temp'; ev('hoseDone'); }
    }
    return true;
  }
  function setupTemp(t) {
    const S = state.setup;
    if (!S || S.step !== 'temp') return false;
    S.temp = Math.max(C.setup.temp.min, Math.min(C.setup.temp.max, Math.round(t * 2) / 2));
    return true;
  }
  function setupTempOk() {
    const S = state.setup;
    if (!S || S.step !== 'temp') return false;
    if (Math.abs(S.temp - C.setup.temp.want) < 0.01) { S.step = 'done'; S.done = true; ev('tempOk'); }
    else { S.miss += 1; ev('miss', { why: 'temp', temp: S.temp }); }
    return true;
  }
  function setupNext() {
    const S = state.setup;
    if (!here('setup') || !S || !S.done) return false;
    const speed = Math.max(0, Math.min(1, (C.setup.par * 2 - S.t) / C.setup.par));
    state.score.plan += 0.6 * Math.max(0, 1 - S.miss * 0.25) + 0.4 * speed; state.score.planMax += 1;
    next(); return true;
  }

  // ---------- 髪を洗う（マス目を泡でうめる） ----------
  // 髪のある所：頭の四角（0〜1）の中で、角の丸い形（上と横の髪）から顔の楕円を除いた所。絵（hair）に重ねて合わせた。main.js も泡の切り抜きに同じ形を使う
  const W = C.wash;
  const washHair = (u, v) => {
    const x = u - 0.5, y = v - 0.5, F = WASH_SHAPE.face;
    if (Math.abs(x / 0.5) ** WASH_SHAPE.n + Math.abs(y / 0.5) ** WASH_SHAPE.n > 1) return false;
    return ((x - F.x) / F.rx) ** 2 + ((y - F.y) / F.ry) ** 2 > 1;
  };
  const washInside = (c, r) => washHair((c + 0.5) / W.cols, (r + 0.5) / W.rows);
  const WASH_TOTAL = (() => { let n = 0; for (let r = 0; r < W.rows; r++) for (let c = 0; c < W.cols; c++) if (washInside(c, r)) n++; return n; })();
  // u, v：頭の範囲の中の 0〜1 の位置
  function washRub(u, v) {
    const S = state.wash;
    if (!S || S.step !== 'foam' || locked()) return false;
    const c = Math.floor(u * W.cols), r = Math.floor(v * W.rows);
    S.added = []; // 泡が付いたマス（画面はここに泡を描く＝見た目と進み具合がそろう）
    for (const [dc, dr] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { // 指の所と上下左右（十字）
      const cc = c + dc, rr = r + dr;
      if (cc < 0 || rr < 0 || cc >= W.cols || rr >= W.rows || !washInside(cc, rr)) continue;
      const k = rr * 100 + cc;
      if (!S.cells.has(k)) { S.cells.add(k); S.added.push([cc, rr]); }
    }
    S.rate = S.cells.size / WASH_TOTAL;
    if (S.added.length) ev('foam', { rate: S.rate });
    if (!S.voiceAsked && S.rate >= W.voiceAt) { S.voiceAsked = true; S.voiceAsk = true; ev('voiceAsk'); } // 画面は、指を離してから聞く
    if (S.rate >= W.doneRate) { S.step = 'check'; S.checkT = 0; ev('foamDone'); }
    return true;
  }
  // 洗っている途中の声かけ（どれを選んでも先に進む。聞いたほうが「声かけ」）
  const WASH_VOICE = [
    { text: '「かゆいところは、ないですか？」', good: true, reply: { who: 'tanaka', text: '右の耳のうしろを、\nもうちょっと頼むよ。' } },
    { text: '「力の強さ、ちょうどいいですか？」', good: true, reply: { who: 'tanaka', text: 'ちょうどいい。\nあんた、上手だな。' } },
    { text: '（何も言わずに、だまって洗う）', reply: { who: 'sato', alt: true, text: '洗いながら声をかけると、田中さんも安心するし、\n気持ちいい所も教えてもらえるよ。' } },
  ];
  function washVoice(k) {
    const S = state.wash;
    if (!S || !S.voiceAsk) return false;
    const c = WASH_VOICE[k]; if (!c) return false;
    S.voiceAsk = false; S.voice = k;
    state.score.voiceMax += 1; if (c.good) { state.score.voice += 1; ev('good'); } else ev('soft');
    return true;
  }
  // 右耳のうしろの赤み（いつもと違うところ）に気づいて、看護師さんに伝える
  // 洗い終えたら、流す前に肌のチェック：赤い所をタップすると「流す」へ。しばらく見つからないと看護師さんが場所を教える（必ず先へ進める）
  function washSpot() {
    const S = state.wash;
    if (!S || S.step !== 'check' || S.voiceAsk) return false;
    state.spotFound = true; state.spotQuick = !S.hint; S.step = 'rinse'; ev('spot');
    return true;
  }
  function washRinse() {
    const S = state.wash;
    if (!S || S.step !== 'rinse' || S.voiceAsk) return false;
    S.step = 'done'; S.done = true; ev('rinse');
    return true;
  }
  function washNext() {
    const S = state.wash;
    if (!here('wash') || !S || !S.done || locked()) return false;
    state.score.notice += state.spotQuick ? 1 : 0.6; // 気づき（2つ目）：教えてもらう前に気づけたら満点
    next(); return true;
  }

  // ---------- ホース巻き（3D）：指で円を描く。角度の合計で巻く ----------
  // a：画面の中心から見た指の角度（ラジアン）
  function hoseTurn(a) {
    const H = state.hose;
    if (!H || H.done || locked()) return false;
    if (H.last === null) { H.last = a; return true; }
    let d = a - H.last; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    H.last = a;
    if (Math.abs(d) > 1.2) return true; // 飛びすぎ（指をはなして別の所を押した）は数えない
    if (d < 0) { // 反対向き（画面で反時計回り）は巻けない。半周ぶん続いたら先輩が教える
      H.rev += -d;
      if (H.rev > Math.PI && !H.revShown) { H.revShown = true; H.revs += 1; ev('hoseReverse'); }
      return true;
    }
    if (d > 0.02) { H.rev = 0; H.revShown = false; }
    if (!H.started) { H.started = true; ev('hoseStart'); }
    H.acc += d;
    if (H.tangle > 0) return true; // からまっている間は巻けない（少し待てばほどける）
    const before = Math.floor(Math.abs(H.angle) / (2 * Math.PI));
    H.angle += d; // 時計回り（お手本の向き）だけ巻ける
    const after = Math.floor(H.angle / (2 * Math.PI));
    if (after > before) { // 1周：ちょうどいい速さで巻けたら「きれい巻き」が続く
      if (H.loopOk) { H.combo += 1; H.good += 1; H.maxCombo = Math.max(H.maxCombo, H.combo); } else H.combo = 0;
      H.loopOk = true; ev('hoseLoop', { n: after, combo: H.combo });
    }
    if (H.angle >= C.hose.turns * 2 * Math.PI) { H.done = true; state.hoseTime = H.t; ev('hoseDone', { time: H.t }); }
    return true;
  }
  // 指の回る速さ（なめらかにした値）。速すぎる状態が続くとからまる
  function hoseStep(dt) {
    const H = state.hose, Hc = C.hose;
    H.t += dt;
    H.rate += (H.acc / dt - H.rate) * Math.min(1, dt * 5); H.acc = 0;
    if (H.tangle > 0) { H.tangle -= dt; H.rate *= 0.9; if (H.tangle <= 0) { H.tangle = 0; H.over = 0; ev('hoseFree'); } return; }
    if (H.rate > Hc.fast) { H.over += dt; H.loopOk = false; if (H.over >= Hc.tangleAfter) { H.tangle = Hc.tangleSec; H.tangles += 1; H.combo = 0; ev('hoseTangle'); } }
    else { H.over = Math.max(0, H.over - dt); if (H.rate < Hc.slow && H.rate > 0.3) H.loopOk = false; }
  }
  function hoseRelease() { if (state.hose) state.hose.last = null; }
  function hoseNext() {
    const H = state.hose;
    if (!here('hose') || !H || !H.done || locked()) return false;
    const sp = Math.max(0, Math.min(1, (C.hose.par * 2 - H.t) / C.hose.par));
    state.score.plan += Math.max(0.3, 0.5 + 0.5 * sp - 0.15 * H.tangles); state.score.planMax += 1;
    next(); return true;
  }

  // ---------- 清拭（うでのマス目）：温かいタオルで拭く → 乾いたタオルに替える → 乾いたタオルでふき取る ----------
  // u：腕にそって 0＝肩 … 1＝手先。v：腕の幅の中の位置
  const P = C.wipe;
  const WIPE_TOTAL = P.cols * P.rows;
  function wipeRub(u, v) {
    const S = state.wipe;
    if (!S || S.step !== 'wipe' || locked()) return false;
    // 拭く向き（コツ）：手先から肩へ（u が小さくなる向き）
    if (S.lastU !== null) { const d = u - S.lastU; if (Math.abs(d) > 0.015) { S.moves += 1; if (d < 0) S.up += 1; S.lastU = u; } } else S.lastU = u;
    const c = Math.floor(u * P.cols), r = Math.floor(v * P.rows);
    let added = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const cc = c + dc, rr = r + dr;
      if (cc < 0 || rr < 0 || cc >= P.cols || rr >= P.rows) continue;
      const k = rr * 100 + cc;
      if (!S.cells.has(k)) { S.cells.add(k); added++; }
    }
    S.rate = S.cells.size / WIPE_TOTAL;
    if (added) ev('wipe', { rate: S.rate });
    if (S.rate >= P.doneRate) { S.step = 'swap'; S.lastU = null; ev('wipeWarmDone'); }
    return true;
  }
  function wipeLift() { if (state.wipe) state.wipe.lastU = null; } // 指をはなした（次になぞる向きは、また最初から見る）
  // タオルを乾いたものに替える
  function wipeSwap() {
    const S = state.wipe;
    if (!S || S.step !== 'swap' || locked()) return false;
    S.step = 'dry'; ev('swap');
    return true;
  }
  // 乾いたタオルでふき取る（なぞった所の水気がとれる。ふき終わったら清拭は完了）
  function wipeDry(u, v) {
    const S = state.wipe;
    if (!S || S.step !== 'dry' || locked()) return false;
    const c = Math.floor(u * P.cols), r = Math.floor(v * P.rows);
    let added = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const cc = c + dc, rr = r + dr;
      if (cc < 0 || rr < 0 || cc >= P.cols || rr >= P.rows) continue;
      const k = rr * 100 + cc;
      if (!S.dry.has(k)) { S.dry.add(k); added++; }
    }
    S.dryRate = S.dry.size / WIPE_TOTAL;
    if (added) ev('dry', { rate: S.dryRate });
    if (S.dryRate >= P.dryRate) { S.step = 'done'; S.done = true; state.thanks += 1; ev('thanks'); ev('wipeDone'); }
    return true;
  }
  function wipeNext() {
    const S = state.wipe;
    if (!here('wipe') || !S || !S.done || locked()) return false;
    S.tip = S.moves ? S.up / S.moves : 0; // 手先から肩へ拭けた割合
    state.score.plan += 0.4 + 0.6 * Math.min(1, S.tip / 0.8); state.score.planMax += 1;
    next(); return true;
  }

  // ---------- 夕方の記録 ----------
  function recordToggle(id) {
    const R = state.record;
    if (!R || R.checked || locked()) return false;
    if (!R.picked[id] && Object.values(R.picked).filter(Boolean).length >= RECORD_PICK) return false; // 3つ目は選べない（先にどれかを外す）
    R.picked[id] = !R.picked[id];
    return true;
  }
  function recordSend() {
    const R = state.record;
    if (!R || R.checked || locked()) return false;
    if (Object.values(R.picked).filter(Boolean).length !== RECORD_PICK) return false;
    let ok = 0; const n = RECORD_PICK;
    for (const r of RECORD) if (R.picked[r.id] && r.keep) ok++;
    R.checked = true; R.ok = ok; R.n = n;
    state.score.notice += ok / n; // 気づき（3つ目）
    ev(ok === n ? 'good' : 'soft');
    return true;
  }
  function recordNext() {
    const R = state.record;
    if (!here('record') || !R || !R.checked || locked()) return false;
    next(); return true;
  }

  // ---------- 結果 ----------
  function finish() {
    state.finished = true;
    const sc = state.score;
    const star = (x, max) => (max <= 0 ? 0 : x / max >= 0.85 ? 3 : x / max >= 0.55 ? 2 : 1);
    state.result = {
      voice: star(sc.voice, sc.voiceMax), notice: star(sc.notice, 3), plan: star(sc.plan, sc.planMax),
      thanks: state.thanks, hoseTime: state.hoseTime, time: state.time,
      // 今日の1日（写真のまとめに出す、場面ごとの記録）
      day: {
        lift: state.carry ? state.carry.good : 0, // せーので息が合った回数（3回のうち）
        temp: state.setup ? state.setup.miss === 0 : false, // 湯温を1回で合わせた
        spot: state.spotFound, // 洗髪で赤みに気づいた
        voice: state.wash && state.wash.voice != null ? !!WASH_VOICE[state.wash.voice].good : false, // 洗いながら声をかけた
        tip: state.wipe && state.wipe.moves ? state.wipe.up / state.wipe.moves : 0, // 清拭で手先から肩へ拭けた割合
      },
    };
  }

  // ---------- 時間を進める ----------
  function advance(dt) {
    if (!state.started) return;
    state.time += dt; state.sceneT += dt;
    const t = scene().type;
    if (t === 'load' && state.load && !state.load.done) state.load.t += dt;
    if (t === 'carry' && state.carry) carryStep(dt);
    if (t === 'setup' && state.setup && !state.setup.done) state.setup.t += dt;
    if (t === 'wash' && state.wash) state.wash.t += dt;
    if (t === 'hose' && state.hose && state.hose.started && !state.hose.done) hoseStep(dt);
    if (t === 'wash' && state.wash && state.wash.step === 'check') { const S = state.wash; S.checkT += dt; if (!S.hint && S.checkT >= C.wash.hintAt) { S.hint = true; ev('washHint'); } }
    if (t === 'wipe' && state.wipe) state.wipe.t += dt;
  }
  let acc = 0;
  function tick(dt) { acc += Math.min(dt, 0.25); while (acc >= C.step) { acc -= C.step; advance(C.step); } }

  const actions = {
    start() { if (state.started) return false; state.started = true; enter(1); return true; },
    tap: talkTap, introNext() { if (scene().type !== 'intro' || locked()) return false; next(); return true; }, choose, memoTap, memoNext, loadTap, loadNext,
    carryAim, carryLift, carryNext,
    setupSheet, setupPlace, setupHose, setupTemp, setupTempOk, setupNext,
    washRub, washVoice, washSpot, washRinse, washNext,
    hoseTurn, hoseRelease, hoseNext,
    wipeRub, wipeLift, wipeSwap, wipeDry, wipeNext,
    recordToggle, recordSend, recordNext,
  };
  // 場面へ飛ぶ（チェック用・?scene=）
  function jump(i) { state.started = true; enter(i); }
  return { state, actions, tick, advance, jump, scene, memoHint, memoHit, loadNeedLeft, WASH_VOICE, WASH_TOTAL, washHair };
}
