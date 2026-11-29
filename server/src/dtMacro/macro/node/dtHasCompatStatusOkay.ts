import { ResolveMacroRequest } from '../../helpers';
import { dtCompatGetAnyStatusRaw } from '../raw/node/dtCompatGetAnyStatus';

export async function dtHasCompatStatusOkay({
	macro,
	context,
}: ResolveMacroRequest): Promise<boolean | undefined> {
	if (
		macro.macro !== 'DT_HAS_COMPAT_STATUS_OKAY' ||
		macro.args?.length !== 1
	) {
		return;
	}

	return !!(
		await dtCompatGetAnyStatusRaw(macro.args[0].macro, context, 'okay')
	)?.length;
}
