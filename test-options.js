/* 두더지 보기(선지) 점검 — node test-options.js
   단원마다(unit-data.js) 두 모드로 보기를 여러 번 만들어 아래를 확인한다.
   - 보기는 늘 6개, 정답은 1개, 같은 단어가 두 번 나오지 않는다
   - 단어 익히기: 정답과 뜻이 겹치거나 비슷한 단어(SIMILAR_WORD_GROUPS)는 오답으로 나오지 않는다
   js/game.js 의 함수를 그대로 가져와 돌리므로 게임 코드를 고치면 이 검사도 같이 따라간다. */
const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');

const game = fs.readFileSync('js/game.js', 'utf8');
new vm.Script(game);   // 문법 검사

function source(name) {
  const start = game.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `js/game.js 에서 ${name} 함수를 찾지 못했습니다`);
  const end = game.indexOf('\nfunction ', start + 1);
  return game.slice(start, end < 0 ? undefined : end);
}
function block(startText, endText) {
  const start = game.indexOf(startText);
  const end = game.indexOf(endText, start);
  assert.ok(start >= 0 && end > start, `js/game.js 에서 "${startText}" 부분을 찾지 못했습니다`);
  return game.slice(start, end);
}

const window = {};
vm.runInNewContext(fs.readFileSync('unit-data.js', 'utf8'), {window});
const units = window.UNIT_DATA.units;

const context = vm.createContext({Math, state: {}, pool: []});
vm.runInContext('function selectedPool(){return pool}', context);
vm.runInContext(block('const SIMILAR_WORD_GROUPS', 'const state'), context);
for (const name of ['shuffle', 'sample', 'makeSpellingVariants', 'buildOptions']) {
  vm.runInContext(source(name), context);
}
const similar = vm.runInContext('SIMILAR_WORD_MAP', context);
const meanings = ko => ko.split(',').map(s => s.trim()).filter(Boolean);

let checks = 0;
for (const unit of units) {
  context.pool = unit.words.map(w => ({en: w.en, ko: w.ko, category: ''}));
  for (const mode of ['word', 'spelling']) {
    context.state.mode = mode;
    for (const word of context.pool) for (let repeat = 0; repeat < 20; repeat++) {
      const options = context.buildOptions(word);
      const where = `${unit.key} ${mode}: ${word.en}`;
      assert.equal(options.length, 6, `${where} — 보기가 6개가 아닙니다`);
      assert.equal(options.filter(o => o.correct).length, 1, `${where} — 정답이 1개가 아닙니다`);
      assert.equal(options.find(o => o.correct).text, word.en, `${where} — 정답 글자가 다릅니다`);
      assert.equal(new Set(options.map(o => o.text.toLowerCase())).size, 6, `${where} — 같은 보기가 겹칩니다`);
      if (mode === 'word') {
        const answer = new Set(meanings(word.ko));
        const near = similar.get(word.en.toLowerCase()) || new Set();
        for (const o of options.filter(o => !o.correct)) {
          const other = context.pool.find(w => w.en === o.text);
          assert.ok(!near.has(o.text.toLowerCase()), `${where} — 비슷한 단어 ${o.text} 가 오답으로 나왔습니다`);
          assert.ok(!meanings(other.ko).some(m => answer.has(m)), `${where} — 뜻이 같은 ${o.text} 가 오답으로 나왔습니다`);
        }
      }
      checks++;
    }
  }
}
console.log(`통과: ${units.length}개 단원, 보기 ${checks}세트`);
