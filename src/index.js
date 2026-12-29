import { registerBlockType } from '@wordpress/blocks';
import Edit from './edit';
import './editor.scss';


/** Mirror of the PHP attribute schema so the editor agrees on types/defaults. */
function attrSchema( field ) {
	switch ( field.type ) {
		case 'toggle':
			return { type: 'boolean', default: field.default ?? false };
		case 'number':
		case 'range':
			return { type: 'number', default: field.default ?? 0 };
		case 'image':
		case 'file':
		case 'link':
			return { type: 'object', default: field.default ?? null };
		case 'repeater':
		case 'flexible':
		case 'checkbox':
		case 'gallery':
			return { type: 'array', default: field.default ?? [] };
		case 'post':
		case 'taxonomy':
		case 'user':
			// Entity ids: a list when multiple, otherwise a single id (0 = none).
			return field.multiple
				? { type: 'array', default: [] }
				: { type: 'number', default: 0 };
		default:
			return { type: 'string', default: field.default ?? '' };
	}
}

const data = window.SyntaxionBlocks || { blocks: [] };

data.blocks.forEach( ( schema ) => {
	const attributes = {};
	schema.fields.forEach( ( field ) => {
		attributes[ field.name ] = attrSchema( field );
	} );

	registerBlockType( schema.name, {
		apiVersion: 3,
		title: schema.title,
		category: schema.category,
		icon: schema.icon,
		attributes,
		// One generic editor for every block. PHP renders the front end.
		edit: ( props ) => <Edit { ...props } schema={ schema } />,
		save: () => null,
	} );
} );
