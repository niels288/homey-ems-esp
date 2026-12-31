const { Gateway, isKeyError } = require("./gateway");

/** What Homey found on the network that announces itself the way EMS-ESP does (`.homeycompose/discovery/ems-esp.json`). */
function announced(homey) {
	return Object.values(
		homey.discovery.getStrategy("ems-esp").getDiscoveryResults(),
	);
}

/**
 * The announced hosts that really are EMS-ESP gateways: another web server can announce itself the same way, so each is asked.
 * A gateway that wants an API key first counts: pairing asks for the key.
 * @param {{ id: string, address: string }[]} results
 */
async function gatewaysAmong(results) {
	const answers = await Promise.allSettled(
		results.map(({ address }) => new Gateway(address).emsDevices()),
	);
	return results
		.filter(
			(_, i) =>
				answers[i].value?.length > 0 ||
				(answers[i].reason && isKeyError(answers[i].reason)),
		)
		.map(({ id, address }) => ({ name: id, host: address }));
}

/**
 * The new address of a gateway that no longer answers at `host`, or null. The new address must serve the same EMS device type:
 * following a name blindly could end at another heating system.
 */
async function movedTo(results, { name, host, type, token }) {
	const result = results.find(
		({ id, address }) => id === name && address !== host,
	);
	if (!result) return null;
	const devices = await new Gateway(result.address, token)
		.emsDevices()
		.catch(() => []);
	return devices.some((device) => device.type === type) ? result.address : null;
}

module.exports = { announced, gatewaysAmong, movedTo };
