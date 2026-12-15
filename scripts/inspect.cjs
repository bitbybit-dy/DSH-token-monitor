const fs = require('node:fs');
const path = require('node:path');
const anchor = process.env.DSH_INSTALL_DIR;
const [mode, target, term] = process.argv.slice(2);
if (mode === 'resolve') {
  console.log('electron', process.versions.electron, 'node', process.versions.node);
  for (const name of target.split(',')) {
    try { console.log(name, path.dirname(require.resolve(name + '/package.json', { paths: [anchor] }))); }
    catch (error) { console.log(name, error.code); }
  }
} else if (mode === 'list') {
  console.log(fs.readdirSync(target).slice(0, 200).join('\n'));
} else if (mode === 'search') {
  const names = fs.statSync(target).isDirectory() ? fs.readdirSync(target).map(name => path.join(target, name)) : [target];
  for (const file of names) {
    if (!fs.statSync(file).isFile() || fs.statSync(file).size > 1024 * 1024) continue;
    const matches = fs.readFileSync(file, 'utf8').split(/\r?\n/).map((text, index) => ({text, line:index+1})).filter(row => row.text.includes(term));
    if (matches.length) console.log(file + '\n' + matches.slice(0,20).map(row=>row.line+': '+row.text.slice(0,200)).join('\n') + (matches.length>20?'\n(truncated)':''));
  }
} else throw new Error('Unknown inspection mode');
