#!/usr/bin/env node
/*
 * 教育データ情報法データベース ── 公開版ビルドスクリプト
 *
 *   node tools/build-public.js <フル版フォルダ>
 *
 * フル版フォルダの index.html と data.js を読み、data.js から
 * 検討メモ（memo / thesis）を取り除いたものを information-law/ に書き出す。
 *
 * フル版（メモ入り）はこのリポジトリに置かないこと。リポジトリは public。
 * フル版は手元のフォルダか非公開のページにだけ置く。
 *
 * 漏れを検知したら書き出さずに異常終了する。
 */

'use strict';
const fs = require('fs');
const path = require('path');

const SRC = process.argv[2];
const OUT = path.join(__dirname, '..', 'information-law');

if (!SRC) {
  console.error('使い方: node tools/build-public.js <フル版フォルダ>');
  console.error('例:     node tools/build-public.js ~/Documents/edu-infolaw-db');
  process.exit(1);
}

const srcData = path.join(SRC, 'data.js');
const srcHtml = path.join(SRC, 'index.html');
for (const f of [srcData, srcHtml]) {
  if (!fs.existsSync(f)) { console.error('見つかりません: ' + f); process.exit(1); }
}

/* ---- 1. フル版を読む ---------------------------------------------- */
global.window = {};
new Function(fs.readFileSync(srcData, 'utf8'))();
const DB = global.window.DB;
if (!DB || !DB.provisions) { console.error('data.js の形式が想定と違います'); process.exit(1); }

/* ---- 2. メモを落とす ---------------------------------------------- */
const removed = { thesis: 0, cellMemo: 0, provMemo: 0, locator: 0 };
DB.axes.forEach(a => { if (a.thesis !== undefined) { delete a.thesis; removed.thesis++; } });
DB.cells.forEach(c => { if (c.memo) removed.cellMemo++; delete c.memo; });
DB.provisions.forEach(p => { if (p.memo) removed.provMemo++; delete p.memo; });

// 判例・先行研究・参考文献・用語・法令等。memo と thesis（検討メモ）に加えて、
// 節番号 at も落とす。公開版では登場順（order）だけを残す。
['cases', 'studies', 'biblio', 'glossary', 'instruments'].forEach(k => {
  (DB[k] || []).forEach(o => {
    if (o.thesis !== undefined) { delete o.thesis; removed.thesis++; }
    if (o.memo !== undefined) { delete o.memo; removed.provMemo++; }
    if (o.at !== undefined) { delete o.at; removed.locator++; }
  });
});

// 参考文献の表記そのものに「本稿」と書かれている箇所だけ言い換える。
// （対象は決め打ちで、他の語を含む漏れはこの後の検査で止まる。）
let reworded = 0;
(DB.biblio || []).forEach(b => {
  if (b.text && b.text.includes('本稿の基準日現在')) {
    b.text = b.text.split('本稿の基準日現在').join('2026年11月現在');
    reworded++;
  }
});

delete DB.meta.owner;   // 氏名・所属は公開版に載せない

DB.meta.note = '条文は一次資料から全文を収録している（取得できなかったものは「条文全文は未取得」と表示する）。'
             + '要旨・比較要約は作成者による要約であり、引用に用いる際は必ず出典リンクから原典を確認すること。'
             + '「要検証」タグの付いた項目は未確認。';

const header = `/* ------------------------------------------------------------------
   教育データ情報法データベース ── データ本体（公開版）

   tools/build-public.js がフル版から自動生成したファイルです。
   直接編集しないでください。フル版を直してから生成し直してください。
   ------------------------------------------------------------------ */

window.DB = `;
const out = header + JSON.stringify(DB, null, 1) + ';\n';

/* ---- 3. 漏れの検査（ここで止める） --------------------------------- */
// 公開版に出てはいけない語。氏名など個別の語を足したいときはここに追加する
// （このファイルもリポジトリに入るので、氏名そのものは書かないこと）。
const BANNED = ['本稿', '立法提案', '修士論文', '修論'];
const problems = [];

BANNED.forEach(w => { if (out.includes(w)) problems.push('data.js に「' + w + '」が残っています'); });
['"memo"', '"thesis"', '"owner"'].forEach(k => {
  if (out.includes(k)) problems.push('data.js に ' + k + ' キーが残っています');
});

const html = fs.readFileSync(srcHtml, 'utf8');
// index.html 側は、データを持たないラベル文字列だけ許容する
const allowedInHtml = ["content:'本稿メモ　'", '<b>本稿との接続　</b>'];
let htmlCheck = html;
allowedInHtml.forEach(s => { htmlCheck = htmlCheck.split(s).join(''); });
BANNED.forEach(w => { if (htmlCheck.includes(w)) problems.push('index.html に「' + w + '」が残っています'); });

if (problems.length) {
  console.error('\n公開版を書き出しませんでした。次を直してください:');
  problems.forEach(p => console.error('  - ' + p));
  process.exit(1);
}

/* ---- 4. 書き出す --------------------------------------------------- */
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'data.js'), out);

// data.js の内容から版を作り、index.html の読み込みに付ける。
// これをしないと、index.html だけが新しくなってデータが古いままという
// 食い違いがブラウザのキャッシュで起きる。
// フル版の index.html には付けない（file:// で開けなくなるため）。
const crypto = require('crypto');
const ver = crypto.createHash('sha1').update(out).digest('hex').slice(0, 10);
let outHtml = fs.readFileSync(srcHtml, 'utf8');
const beforeHtml = outHtml;
outHtml = outHtml.replace(/<script src="data\.js(?:\?v=[0-9a-f]+)?"><\/script>/,
                          '<script src="data.js?v=' + ver + '"></script>');
if (outHtml === beforeHtml) {
  console.error('公開版を書き出しませんでした: index.html の data.js の読み込みが見つかりません。');
  process.exit(1);
}
fs.writeFileSync(path.join(OUT, 'index.html'), outHtml);

const unver = DB.provisions.filter(p => p.verified === false).length;
console.log('公開版を書き出しました: ' + OUT);
console.log('  言い換え … 参考文献の表記 ' + reworded + ' 件');
console.log('  除去 … thesis ' + removed.thesis + ' / セルのメモ ' + removed.cellMemo
          + ' / メモ ' + removed.provMemo + ' / 節番号 ' + removed.locator);
console.log('  収録 … 論点 ' + DB.axes.length + ' / 法令等 ' + DB.instruments.length
          + ' / 条文 ' + DB.provisions.length + '（うち要検証 ' + unver + '）'
          + ' / 判例 ' + (DB.cases || []).length
          + ' / 先行研究 ' + (DB.studies || []).length
          + ' / 参考文献 ' + (DB.biblio || []).filter(b => b.kind !== 'sub').length);
console.log('  検査 … 漏れなし');
console.log('\n次: git add information-law && git commit && git push');
