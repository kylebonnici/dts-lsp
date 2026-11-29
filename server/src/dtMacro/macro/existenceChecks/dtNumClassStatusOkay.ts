import { ResolveMacroRequest } from '../../helpers';
import { dtClassGetAnyStatusRaw } from '../raw/existenceChecks/dtClassGetAnyStatus';

export async function dtNumClassStatusOkay({
	macro,
	context,
}: ResolveMacroRequest): Promise<number | undefined> {
	if (
		macro.macro !== 'DT_NUM_CLASS_STATUS_OKAY' ||
		macro.args?.length !== 1
	) {
		return;
	}

	return (await dtClassGetAnyStatusRaw(macro.args[0].macro, context, 'okay'))
		?.length;
}
