// Replay local desk exports with the browser's observation rules, without a server.
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync(__dirname + '/../integration/desk_study.js', 'utf8');
const {deskDefaults, deskVersion, deskObserve, deskTrial, deskValid} = vm.runInNewContext(
  src + '\n;({deskDefaults,deskVersion,deskObserve,deskTrial,deskValid})',
  {CandleStudies: require('../workspace/indicators')},
);
if (!process.argv[2]) throw Error('node tests/replay_desk.js <导出试算.json> [参数覆盖.json]');
const read = (file) => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/, ''));
const file = read(process.argv[2]);
const patch = process.argv[3] ? read(process.argv[3]) : {};
if (!patch || Array.isArray(patch) || typeof patch !== 'object' ||
    Object.keys(patch).some(k => !Object.hasOwn(deskDefaults, k))) throw Error('包含未识别的试算参数');
const samples = file.stocks ? Object.entries(file.stocks).map(([code, rows]) => ({
  code, inputs: rows.map(([date, b]) => ({...b,date})), parameters: deskDefaults,
  date: rows.at(-1)[0], version: deskVersion,
})) : [file];
for (const {code,inputs,date,version,parameters,replay} of samples) {
  const trial = {...parameters,...patch};
  if (!['observation-v1',deskVersion].includes(version) || !deskValid(parameters) || !deskValid(trial)) throw Error('版本或参数无效');
  if (!inputs.length || inputs.at(-1).date !== date ||
      inputs.some((x,i) => !/^\d{4}-\d{2}-\d{2}$/.test(x.date) || (i && x.date <= inputs[i-1].date)))
    throw Error('输入日期或顺序不符');
  const run = p => deskTrial(inputs,version==='observation-v1'?{...p,boxVersion:1}:p);
  const before = run(parameters), after = run(trial);
  if (replay && JSON.stringify(before) !== JSON.stringify(replay)) throw Error('原始回放与当前代码不一致');
  const changes = after.flatMap((row,i) => JSON.stringify(row) === JSON.stringify(before[i])
    ? [] : [{before:before[i],after:row}]);
  console.log(JSON.stringify({code,date,version,parameters,trial,days:inputs.length,
    latest:deskObserve(inputs,trial),changedDays:changes.length,changes}));
}
