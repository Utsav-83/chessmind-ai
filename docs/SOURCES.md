# Historical game sources

Online historical sources are disabled. Do not enable an online adapter until
the source owner and terms have been reviewed and every field below is recorded.

## Online source review template

Copy this section for each proposed source. `TBD` means the source is not
approved and must remain disabled.

- Source name: TBD
- Terms of service URL: TBD
- Data licence and attribution requirements: TBD
- Permitted storage and redistribution: TBD
- Rate limit and required request identification: TBD
- Date checked (YYYY-MM-DD): TBD
- Reviewed by: TBD
- Enabled: **No**

## Local dataset

The backend reads local PGN files from `HISTORICAL_PGN_DIR`. Each file must
contain one valid standard-chess game with both player names. Only add data the
project is licensed or otherwise authorized to use. The adapter indexes files
and validates them with the same PGN rules used for uploads. The synthetic
games in frontend mocks are test fixtures and are not a production historical
dataset.
