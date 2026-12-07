# [1.3.0](https://github.com/rezaa-cmV6YWE/performai-api/compare/v1.2.0...v1.3.0) (2026-12-07)

### Features

- fall back to zetaraku arcade-songs for song data ([2c06b1b](https://github.com/rezaa-cmV6YWE/performai-api/commit/2c06b1bedaf991ed15e2fa454e0e524c07728f60))

# [1.2.0](https://github.com/rezaa-cmV6YWE/performai-api/compare/v1.1.0...v1.2.0) (2026-12-06)

### Bug Fixes

- **auth:** share one clal exchange between concurrent requests ([faef40f](https://github.com/rezaa-cmV6YWE/performai-api/commit/faef40f0d02965d1f8ab77252778fb731e3bd459))
- **chunithm:** sum total rating in integer hundredths ([c4d001d](https://github.com/rezaa-cmV6YWE/performai-api/commit/c4d001d69cb807830dec015f5a3a87bede46d45a))
- stop leaking credentials via login redirect and 422 messages ([16eef44](https://github.com/rezaa-cmV6YWE/performai-api/commit/16eef4435d9cfd390077d1750001b409ded20eae))

### Features

- **maimai:** add album endpoint with signed photo links ([f7dbe11](https://github.com/rezaa-cmV6YWE/performai-api/commit/f7dbe11e09e445bb92f9dfd9eab5b0019fd9a5cc))
- **maimai:** add friends endpoint with name search ([662bacc](https://github.com/rezaa-cmV6YWE/performai-api/commit/662baccc4cc7e24319fad2a3d46d791ae6842d33))
- **maimai:** add player stats endpoint ([3cf4746](https://github.com/rezaa-cmV6YWE/performai-api/commit/3cf474623a81906a440b3d4ad96f6ba6a0fa534a))

# [1.1.0](https://github.com/rezaa-cmV6YWE/performai-api/compare/v1.0.1...v1.1.0) (2026-11-28)

### Bug Fixes

- **maimai:** use fdx icon files for fdx/fdx+ badges ([2a30b47](https://github.com/rezaa-cmV6YWE/performai-api/commit/2a30b479f4f9106ce86e9037ae7f8966c98cc8d8))

### Features

- add structured logging with pino ([70faa06](https://github.com/rezaa-cmV6YWE/performai-api/commit/70faa06f2fa0372833ab09063a3cb2b888d248aa))
- detect SEGA maintenance and return 503 MAINTENANCE ([cdae9e7](https://github.com/rezaa-cmV6YWE/performai-api/commit/cdae9e7ddb4f51b328e144e1c951d28e25fda05a))

## [1.0.1](https://github.com/rezaa-cmV6YWE/performai-api/compare/v1.0.0...v1.0.1) (2026-11-27)

### Bug Fixes

- **maimai:** correct rating version detection and factors ([d6474ef](https://github.com/rezaa-cmV6YWE/performai-api/commit/d6474ef745eaeb4746a9dccbe200ad0e0ecc6178))

# 1.0.0 (2026-09-14)

### Bug Fixes

- **cookie:** cross domain cookie poisoning ([4c79bef](https://github.com/rezaa-cmV6YWE/performai-api/commit/4c79befa63476c2ebed9f8c476df4ccbe1f99c86))
- **cookie:** not returning full cookie on prod ([7221bd2](https://github.com/rezaa-cmV6YWE/performai-api/commit/7221bd2cfe5d8ee9331c13478a7cdb14b0aae01c))
- **maimai:** wrong fdx icon ([6eb4d5c](https://github.com/rezaa-cmV6YWE/performai-api/commit/6eb4d5c2f28f3d0cfea49cb35dbe1684f59f5bc6))

### Features

- add root redirect to docs ([49d2f6d](https://github.com/rezaa-cmV6YWE/performai-api/commit/49d2f6d467cc672688418c52850c589ec8657ce0))
- **chunithm:** add chunithm login and refactor maimai auth to be shared across games ([81e40a7](https://github.com/rezaa-cmV6YWE/performai-api/commit/81e40a75b68352490920605d3382a92dc6ee51fc))
- **chunithm:** add profile route ([255cfaa](https://github.com/rezaa-cmV6YWE/performai-api/commit/255cfaa3fbdeb0fcbf1eda3911ee0f80ca863e5d))
- **chunithm:** add rating calculation ([bbe85b8](https://github.com/rezaa-cmV6YWE/performai-api/commit/bbe85b804de02a90e6be2b0ef771aed0b00df2ce))
- hide root from openapi ([627abe7](https://github.com/rezaa-cmV6YWE/performai-api/commit/627abe71bdeff18a3d757b0acdbaf831a745f104))
- **maimai:** add circle name and class to profile ([f78c6c2](https://github.com/rezaa-cmV6YWE/performai-api/commit/f78c6c2b173d60ed3e7fd824f47cced9235ecd28))
- **maimai:** add login and profile route ([e1ed711](https://github.com/rezaa-cmV6YWE/performai-api/commit/e1ed711ace11b5e729ea61d697063d00b070e990))
- **maimai:** add profile and rating ([b68efb1](https://github.com/rezaa-cmV6YWE/performai-api/commit/b68efb18beb903ae04d98c89a88c7fea9730d7ee))
- **maimai:** includ clal on cookie ([0744433](https://github.com/rezaa-cmV6YWE/performai-api/commit/0744433ff0d560847b359cb4efe41b4306a9bd16))
- migrate to elysia ([dbf2254](https://github.com/rezaa-cmV6YWE/performai-api/commit/dbf22543516cfb8838e561affb9fb008f199f4ae))
- **openapi:** add scalar for api documentation ([f380385](https://github.com/rezaa-cmV6YWE/performai-api/commit/f38038579ee66a28bd87e2b8ee9fe678149ff3cc))
- **profile:** add active frame and nameplate ([ac32e3f](https://github.com/rezaa-cmV6YWE/performai-api/commit/ac32e3f2a476fb2ced5126e67ced1a66a28fb641))
- project setup ([80c21a1](https://github.com/rezaa-cmV6YWE/performai-api/commit/80c21a1cc5dcfafe3190383fd9e860c2c95825c9))
