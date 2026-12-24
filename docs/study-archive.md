# From simulated vacuum loss to a retained incident

Open [Fleet](https://astheno-sphere.github.io/warehouse-management-research/god-panel.html?v=31#trial) and select an on-shift picker. Start a vacuum trial. Three consecutive simulated readings below 40 kPa trigger a hold. These thresholds are illustrative only.

1. Review the vacuum trace and the halted mission. The other available pickers can serve queued jobs.
2. In Repair lab, document the simulated action and review the grip check. A matching note and passing check are required before simulated release. The grip check alone cannot establish vacuum safety.
3. Return to Fleet in the same tab. The model assumes restoration of vacuum and counts three subsequent deliveries. The observation is not a physical repair validation.
4. Open Reliability and export the selected incident JSON. A later export of the same stop can include additional release evidence. Keep the original exports.

## Local retention

From the repository root, use Python 3.10 or newer. Keep the database outside the repository.

```sh
python3 scripts/study_archive.py --db "$HOME/warehouse-study.sqlite" incident-study.json
python3 scripts/study_archive.py --db "$HOME/warehouse-study.sqlite"
```

The first command appends changed incident snapshots. The second reports distinct stops and snapshot counts by asset and mode. Identical incident snapshots are ignored. The importer checks structure and cross-references, not authenticity. Browser simulation exports remain separate from operational events. No automatic upload, live commands, user authentication or production release authority is provided.

## Regression checks

```sh
node tests/study.cjs
node tests/lifecycle.cjs
python3 -m unittest discover -s tests -p test_study_archive.py
```

The lifecycle check uses a mock DOM and in-memory storage. It exercises the real page scripts without writing to a user's browser.
