# Barcode nutrition

FitCrew uses the [Open Food Facts server](https://github.com/openfoodfacts/openfoodfacts-server) as its food catalogue and [ZXing Browser](https://github.com/zxing-js/browser) to decode barcodes on the device. The [Open Food Facts v3 API](https://openfoodfacts.github.io/openfoodfacts-server/api/) provides the GTIN, product name and nutrition reference. Lookups send only the barcode to Open Food Facts. FitCrew keeps journal entries and portion information within its own workspace.

## Indian catalogue coverage

An Open Food Facts query for India-tagged products returned 27,080 entries during implementation. This includes records with incomplete labels. Sample lookups covered Parle-G, Britannia Bourbon and Sting Energy. A second Parle-G pack was present but had materially inconsistent kcal and kJ values. This spot check does not establish a market-wide match rate. [India catalogue](https://in.openfoodfacts.org/) · [Product API](https://github.com/openfoodfacts/openfoodfacts-server/blob/main/docs/api/ref/api-v3.yaml)

[GS1 India DataKart](https://www.gs1india.org/services/datakart) offers brand-owner product data. Its consumer app and subscription services require separate access and nutrition-field evaluation for an integration. [OpenMRP](https://github.com/openmrp-in/openmrp) focuses on Indian GTINs, prices and pack information. [ICMR–NIN food composition tables](https://www.nin.res.in/ebooks/IFCT2017_16122024.pdf) describe Indian foods using food composition codes. [FatSecret barcode lookup](https://platform.fatsecret.com/docs/v3/food.find_id_for_barcode) is a commercial option with [paid access to non-US datasets](https://platform.fatsecret.com/upgrade-account).

## Logging

Scan an EAN or UPC code, select a photo of it, or enter the printed digits. Compare the result with the pack, then enter the amount in grams, millilitres or labelled servings. The camera requires a secure browser origin and permission. Barcode photo decoding takes place on the device.

FitCrew calculates portions from a single complete packaging or manufacturer nutrition panel for the product as sold. It never converts between mass and volume or falls back to generic food data. Missing fibre stays unknown. The review shows label values before the portion is entered, and the portion preview uses the same calculation as the save endpoint. The journal stores the product, source, label, and amount used at the time of save.

Packaged products with missing or inconsistent data cannot be logged from their barcode. Homemade and unpackaged meals require a separate logging feature.
