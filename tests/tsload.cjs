// shared/*.ts 를 빌드 없이 읽는다(typescript 로 옮겨 적기만). shared 안의 ./파일 도 같은 방법으로
const fs = require('fs')
const path = require('path')
const ts = require(path.join(__dirname, '../node_modules/typescript'))

const cache = new Map()
function loadShared(file) {
  const f = file.endsWith('.ts') ? file : `${file}.ts`
  if (cache.has(f)) return cache.get(f)
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../shared', f), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  const m = { exports: {} }
  cache.set(f, m.exports)
  const req = (r) => (r.startsWith('./') ? loadShared(r.slice(2)) : require(r))
  new Function('module', 'exports', 'require', code)(m, m.exports, req)
  return m.exports
}

/** src · electron 의 파일을 빌드 없이 읽는다. stubs: 불러오는 이름(또는 그 끝) → 대신 쓸 것 */
function loadSrc(file, stubs = {}, seen = new Map()) {
  const root = path.join(__dirname, '..')
  const f = path.resolve(root, file)
  if (seen.has(f)) return seen.get(f).exports
  const m = { exports: {} }
  seen.set(f, m)
  const code = ts.transpileModule(fs.readFileSync(f, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText
  const req = (r) => {
    for (const k of Object.keys(stubs)) if (r === k || r.endsWith(`/${k}`)) return stubs[k]
    if (!r.startsWith('.')) return require(r)
    const at = path.resolve(path.dirname(f), r)
    return loadSrc(['', '.ts', '.tsx'].map((e) => at + e).find((p) => fs.existsSync(p) && fs.statSync(p).isFile()), stubs, seen)
  }
  new Function('module', 'exports', 'require', code)(m, m.exports, req)
  return m.exports
}

module.exports = { loadShared, loadSrc }
