const { readFileSync } = require('node:fs');

const subject = /^(?:build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(?:\([^()\s][^()\r\n]*\))?!?: \S/;
const gitSubject = /^(?:Merge |Revert "|(?:fixup|squash|amend)! )/;

// Match the complete display name so a person like Claude Martin is allowed.
const tool = /^(?:claude(?: code| (?:opus|sonnet|haiku) \d+(?:\.\d+)*)?|anthropic|openai|chat[ -]?gpt|gpt|(?:openai )?codex|(?:github )?copilot|cursor|gemini|bard|llama|windsurf|aider|devin(?: ai)?|tabnine|amazon q|artificial intelligence|ai[ -](?:assistant|agent|model|pair|bot))(?:\[bot\])?$/i;

function checkMessage(message, isTitle = false) {
  const lines = isTitle ? [message] : message.split(/\r?\n/);
  const first = lines.find(line => line.trim()) || '';
  if (!subject.test(first) && (isTitle || !gitSubject.test(first))) {
    return 'Use a Conventional Commit subject, for example "fix(search): highlight the selected match".';
  }
  for (const line of lines) {
    const author = line.match(/^\s*Co-authored-by:\s*([^<]+)/i);
    const footer = line.match(/^\s*(?:🤖\s*)?(?:generated|created|written|authored|produced|assisted|built|made|powered) (?:with|by) (.+)/i);
    const name = footer?.[1].trim().replace(/\.$/, '').replace(/^\[([^\]]+)\]\(.*\)$/, '$1');
    if ((author && tool.test(author[1].trim())) || (name && tool.test(name))) {
      return 'Remove the automated attribution line: ' + line;
    }
  }
}

if (require.main === module) {
  const isTitle = process.argv[2] === '--pr-title';
  const message = isTitle ? process.env.PR_TITLE : readFileSync(process.argv[2], 'utf8');
  const error = checkMessage(message, isTitle);
  if (error) {
    console.error(error);
    process.exitCode = 1;
  }
}

module.exports = { checkMessage };
