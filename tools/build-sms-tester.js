// Builds tools/sms-tester.html: a standalone page that embeds the app's real smsParser.ts + merchantRules.ts.
// Usage: node tools/build-sms-tester.js   (re-run after changing the parser)
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const ts = require(path.join(root, 'node_modules', 'typescript'));

const compile = file =>
  ts.transpileModule(fs.readFileSync(path.join(root, 'src', 'utils', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019 },
  }).outputText;

const bundle = `
const __mods = {};
function __def(name, code) { const module = { exports: {} }; new Function('module', 'exports', 'require', code)(module, module.exports, n => __mods[n.replace(/^.*\\//, '')]); __mods[name] = module.exports; }
__def('smsParser', ${JSON.stringify(compile('smsParser.ts'))});
__def('merchantRules', ${JSON.stringify(compile('merchantRules.ts'))});
const { parseSMS, explainRejection, isPaymentAcknowledgement } = __mods.smsParser;
const { applyMerchantRule, merchantKey, isRuleableKey } = __mods.merchantRules;
`;

const html = fs.readFileSync(path.join(__dirname, 'sms-tester.template.html'), 'utf8');
fs.writeFileSync(path.join(__dirname, 'sms-tester.html'), html.replace('/*__BUNDLE__*/', () => bundle));
console.log('Wrote tools/sms-tester.html');
