import { useBlockProps, InspectorControls } from '@wordpress/block-editor';
import { PanelBody } from '@wordpress/components';
import { __ } from '@wordpress/i18n';
import { renderControl, fieldVisible } from './controls';

// Field types that read better edited directly in the canvas.
const CANVAS_TYPES = [ 'text', 'textarea', 'rich', 'image', 'gallery', 'repeater', 'flexible' ];

export default function Edit( { attributes, setAttributes, schema } ) {
	const blockProps = useBlockProps( { className: 'sb-editor-block' } );

	const onChange = ( name ) => ( value ) => setAttributes( { [ name ]: value } );

	// Conditional logic: a field's rules compare against its siblings, which at
	// the top level means the block's own attributes.
	const visible = schema.fields.filter( ( f ) => fieldVisible( f, attributes ) );
	const canvasFields = visible.filter( ( f ) => CANVAS_TYPES.includes( f.type ) );
	const panelFields = visible.filter( ( f ) => ! CANVAS_TYPES.includes( f.type ) );

	return (
		<>
			{ panelFields.length > 0 && (
				<InspectorControls>
					<PanelBody title={ __( 'Block fields', 'syntaxionblocks' ) }>
						{ panelFields.map( ( field ) =>
							renderControl( field, attributes[ field.name ], onChange( field.name ) )
						) }
					</PanelBody>
				</InspectorControls>
			) }

			<div { ...blockProps }>
				<div className="sb-editor-block__title">{ schema.title }</div>
				{ canvasFields.map( ( field ) =>
					renderControl( field, attributes[ field.name ], onChange( field.name ) )
				) }
			</div>
		</>
	);
}
