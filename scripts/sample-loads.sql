-- A signed-in driver with two loads and messages, for the emulator, which has
-- no server to sign in to (scripts/open-on-emulator.sh). There is no token
-- either: the last sync was told to wait, so the next doesn't miss it before
-- the pictures are taken. The trip's positions come faster than on the road.
BEGIN;
CREATE TEMP TABLE t AS SELECT CAST(strftime('%s', 'now') AS INTEGER) * 1000 AS now;

INSERT OR REPLACE INTO meta (key, value)
SELECT 'driver', '"driver-1"'
UNION ALL SELECT 'profile:driver-1', '{"id":"driver-1","name":"Abel Tadesse","phone":"0912345601","company":"Awash Freight","vehicle":"3-AA-47210","must_change_pin":false,"sms_number":"6060","office_phone":"0116000000","settings":{"language":"","battery_saver":false,"vibrate":true}}'
UNION ALL SELECT 'sync:driver-1', json_object('trouble', 'busy', 'retryAt', now + 840000, 'lastSyncAt', now, 'clockOffset', 0) FROM t
UNION ALL SELECT 'config', '{"etag":null,"config":{
  "moves":{
    "assigned":[{"to":"in_transit","move":"in_transit"}],
    "in_transit":[{"to":"arrived","move":"arrived"},{"to":"delayed","move":"delayed"},{"to":"issue","move":"issue"},{"to":"delivered","move":"delivered"}],
    "arrived":[{"to":"delivered","move":"delivered"},{"to":"issue","move":"issue"}],
    "delivered":[]},
  "gps":{"interval_s":2,"parked_after_s":25,"parked_check_s":4},
  "sms_commands":{"in_transit":"ET {ref} 1","delayed":"ET {ref} 2","arrived":"ET {ref} 3","issue":"ET {ref} 5"},
  "delay_reasons":[{"code":"road_conditions","label":"Road conditions"},{"code":"weather","label":"Weather"},{"code":"other","label":"Other"}],
  "location_reasons":[{"code":"met_elsewhere","label":"Met them elsewhere"},{"code":"address_wrong","label":"The address is wrong"},{"code":"other","label":"Other"}],
  "max_photos":3,"photo_max_px":1280,"photo_quality":0.6,
  "labels":{
    "en":{
      "status":{"assigned":"Assigned","in_transit":"In transit","arrived":"Arrived","delivered":"Delivered"},
      "priority":{"urgent":"Urgent"},
      "move":{"in_transit":"Start trip","arrived":"I''ve arrived","delayed":"Report a delay","issue":"Report a problem","delivered":"Record delivery"},
      "reason":{"road_conditions":"Road conditions","weather":"Weather","met_elsewhere":"Met them elsewhere","address_wrong":"The address is wrong","other":"Other"}},
    "am":{
      "status":{"assigned":"ተመድቧል","in_transit":"በጉዞ ላይ","arrived":"ደርሷል","delivered":"ተረክቧል"},
      "priority":{"urgent":"አስቸኳይ"},
      "move":{"in_transit":"ጉዞ ጀምር","arrived":"ደርሻለሁ","delayed":"መዘግየት አሳውቅ","issue":"ችግር አሳውቅ","delivered":"ርክክብ መዝግብ"},
      "reason":{"road_conditions":"የመንገድ ሁኔታ","weather":"የአየር ሁኔታ","met_elsewhere":"ሌላ ቦታ ተገናኘን","address_wrong":"አድራሻው የተሳሳተ ነው","other":"ሌላ"}}}}}';

INSERT OR REPLACE INTO shipments
  (driver_id, id, tracking_number, ref, status, priority, eta, updated_at, json)
SELECT 'driver-1', 'load-1', 'ET-20261119-4F2K', '4F2K', 'assigned', 'urgent', now + 86400000, now,
  '{"destination_city":"Bahir Dar","destination_address":"Industrial park, gate 3","consignee_name":"Sheba Construction PLC","consignee_phone":"0911000002","customer_name":"Merkato Cement Traders","customer_phone":"0911000001","cargo":"Steel rebar, 12 mm","pieces":"450 bars","weight_kg":18000,"vehicle":"3-AA-47210","instructions":"Call the gate 30 minutes before you get there."}'
FROM t
UNION ALL SELECT 'driver-1', 'load-2', 'ET-20261119-9QX2', '9QX2', 'in_transit', 'normal', now - 3600000, now,
  '{"destination_city":"Djibouti","customer_name":"Hawassa Textile","cargo":"Cotton yarn","pieces":"120 bales","destination_lat":8.7,"destination_lng":39.12,"tolerance_m":500}'
FROM t;

INSERT OR REPLACE INTO messages
  (driver_id, id, shipment_id, tracking_number, "from", body, at, seen_at)
SELECT 'driver-1', 'message-1', 'load-1', 'ET-20261119-4F2K', 'Dawit', 'Road works near Debre Markos. Take it slowly.', now - 7200000, now FROM t
UNION ALL SELECT 'driver-1', 'message-2', 'load-1', 'ET-20261119-4F2K', NULL, 'OK, thank you', now - 7000000, now FROM t
UNION ALL SELECT 'driver-1', 'message-3', 'load-1', 'ET-20261119-4F2K', 'Dawit', 'Unload at gate 3, not gate 1.', now - 600000, NULL FROM t;
COMMIT;
