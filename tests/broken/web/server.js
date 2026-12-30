// Needs a package that is listed, one that nobody listed, and a setting that only the example file names.
const { readFileSync } = require('node:fs');
const ms = require('ms'), odd = require('is-odd');
const unit = readFileSync('.env', 'utf8').match(/UNIT=(.+)/)[1];
const page = `<!doctype html><title>Tally</title><h1>Tally</h1><p>Counts ${unit}. A day has ${ms('1d')} milliseconds, and three is ${odd(3) ? 'odd' : 'even'}.</p><button onclick="out.textContent='Counted ' + (++n)">Count one</button><p id=out>Nothing yet</p><script>let n=0</script>`;
require('node:http').createServer((_, res) => { res.setHeader('content-type', 'text/html'); res.end(page); }).listen(process.env.PORT);
