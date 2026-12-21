# Sources

Checked 2026-12-21. Vendor/reported numbers stay labelled as reported.

## Solwr / WITRON
- WITRON acquires Solwr Robotics (announced 17 Nov 2026), Grab 30 kg, Sort 300→600 pallets/h, ~50 staff, Ålesund HQ: https://www.logisticsinnovation.org/en/logistics/intralogistics/3457-witron-takes-over-solwr-robotics
- Acquisition detail, hybrid facilities, Solwr Software excluded: https://supplychaindigital.com/news/witron-expands-physical-ai-solutions-acquires-solwr-robotics
- Customers ASKO/Coop/James Hall, brownfield fit: https://supply-news.com/2026/11/18/witron-acquires-solwr-robotics-autonomous-warehouse/?pr_page=51

## Frontier landscape
- Three architectures (fixed / goods-to-person / AMR): https://pdpspectra.com/blog/ai-warehouse-robotics-2026/
- Landscape, deployment counts, failure modes (Wi-Fi, SKU metadata): https://www.thestateofplay.ai/practice/warehouse-robotics-navigation-storage-and-fulfilment
- Market correction, integration gap, cube-storage density: https://roboticsbiz.com/warehouse-automation-after-the-boom-what-survives-the-hype-cycle/
- Architecture trade-offs, retrofit preference: https://www.logisticsfocus.com/resources/logistics-tech/the-new-wave-of-warehouse-automation-is-here-we-tested-five-platforms

## CAD automation surfaces
- Onshape FeatureScript vs macros/API, FeatureScript MCP: https://www.onshape.com/en/blog/featurescript-custom-cad-features-vs-macros-api
- Onshape REST API + Labs FeatureScript MCP status: https://automatable.tools/onshape/
- Agentic CAD MCP index (SolidWorks COM, PyAnsys, Onshape): https://github.com/Misaka0x26FE/Awesome-Agentic-CAD/

## Frontier systems expansion (checked 2026-12-21)
- Ocado Hive, Amazon Robotics, Boston Dynamics Stretch: https://robostx.com/articles/warehouse-robots/
- Geek+, Quicktron product lines: https://www.deliecn.com/blog/top-10-tote-four-way-shuttle-robot-factory-in-china-5375221.html
- Libiao sorting robots: https://reusablerobots.com/directory/?country=cn
- Kardex vertical lift: https://www.marketresearch.com/Prof-Research-v4036/Automotive-Automated-Storage-Retrieval-System-43318887/
- KNAPP OSR Shuttle Evo, Vanderlande ADAPTO: https://www.inceptionai.uk/en-UK/electronics-computers/drones-robotics/service-robots/logistics-robots/autonomous-mobile-robots/warehouse-robots/automated-storage-retrieval-systems/mini-load-asrs
- Dematic range: https://company.maxfreights.com/2022/10/26/top-20-warehouse-automation-suppliers-worldwide/
- Swisslog, TGW, Daifuku: https://supplychaindigital.com/top10/top-10-warehouse-automation-vendors
- MiR, Brightpick Autopicker: https://brighterrobots.com/blog/top-ten-robots-for-warehouses
- Dexterity Mech: https://humanoids.org/sectors/warehouse-and-amr
- Agility Digit at GXO: https://roboticsledger.com/research/warehouse-robot-repeat-orders
- Element Logic / MEKO Vestby, Norway: https://www.elementlogic.net/au/news/element-logic-delivers-its-most-advanced-warehouse-automation-in-norway-for-meko/
- WITRON OPM: https://witron.de/en/news/20-years-of-opm-automation-for-100-million-consumers

## Scraped problems
- OpenAlex (keyless) via `scripts/scrape_problems.py`: first 10 records, each with OpenAlex ID and DOI where published.
- Crossref fallback 2026-12-21: OpenAlex returned HTTP 429 on the first deepening query and was not retried. Remaining records are Crossref journal-article metadata (2015+, title relevance gate, DOI per record), tagged `source: crossref` in `problems-scraped.json`. See `docs/library-method.md`.
