# Backtest Lie Detector

Ten checks on a backtest, in plain words: which of the usual ways a backtest lies did it fall into?
Costs left out, too few trades, many variants tried, no benchmark, look-ahead, survivorship, an LLM that already
knew the answer, one trade doing all the work, no out-of-sample period, plain luck.

**Your data never leaves your browser.** The pages make no network calls, and each page's Content Security Policy
blocks them. No analytics, no cookies, no storage.

A passing report does not mean a strategy makes money. It means only that these ten problems were not found.
Analytics only. Not investment advice.

## Use it
- Online: open the site's main page (`index.html`), choose your trades or daily-returns CSV, answer the questions.
- Offline: download this folder and open `index.html` in a browser. Nothing to install.
- What each check does, with a demo and three example reports: `launch/landing.html`.

## Pro pack
A command-line batch checker (many backtests at once, one HTML report each plus a summary CSV) and a GitHub Action
that fails a build on LIKELY LYING. Same checks, same code, still runs only on your machine:
https://kovisko.gumroad.com/l/lie-detector-pro

## License
MIT (see LICENSE). See CHANGELOG.md for versions.
