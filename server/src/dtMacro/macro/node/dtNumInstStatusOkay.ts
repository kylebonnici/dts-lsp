import { ResolveMacroRequest } from '../../helpers';
import { dtCompatGetAnyStatusRaw } from '../raw/node/dtCompatGetAnyStatus';

export async function dtNumInstStatusOkay({
	macro,
	context,
}: ResolveMacroRequest): Promise<number | undefined> {
	if (macro.macro !== 'DT_NUM_INST_STATUS_OKAY' || macro.args?.length !== 1) {
		return;
	}

	return (await dtCompatGetAnyStatusRaw(macro.args[0].macro, context, 'okay'))
		?.length;
}
