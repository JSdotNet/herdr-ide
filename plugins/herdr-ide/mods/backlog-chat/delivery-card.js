// A delivery run's sub-agent card: it opens the Delivery tab of the tool panes instead of the
// sub-agent's conversation. Free of herdr, so delivery-card.test.mjs runs it.

import { tabCommands } from "./tab-commands.js";

export const DELIVERY_RUN = "delivery:flow-runner";

export const isDeliveryRun = (type) => type === DELIVERY_RUN;

// The herdr commands that show the Delivery tab (./tab-commands.js); null when it cannot be shown,
// and the card then drills in as any other.
export const deliveryCommands = (tree, options) => tabCommands(tree, "delivery", options);
