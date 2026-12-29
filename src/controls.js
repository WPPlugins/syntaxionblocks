import {
	TextControl,
	TextareaControl,
	ToggleControl,
	SelectControl,
	RadioControl,
	CheckboxControl,
	RangeControl,
	Button,
	Card,
	CardHeader,
	CardBody,
	Flex,
	FlexItem,
	Spinner,
} from '@wordpress/components';
import { MediaUpload, MediaUploadCheck, RichText } from '@wordpress/block-editor';
import { useState } from '@wordpress/element';
import { useSelect } from '@wordpress/data';
import { store as coreStore } from '@wordpress/core-data';
import { __, sprintf } from '@wordpress/i18n';

/* ---- conditional logic ------------------------------------------------ */

/** Coerce a stored value to a string for comparison ("1"/"0" for booleans). */
function condNorm( v ) {
	if ( v === true ) return '1';
	if ( v === false ) return '0';
	if ( v === null || v === undefined ) return '';
	return String( v );
}

/** Accept true/false as well as 1/0 on the right-hand side of a rule. */
function condTarget( t ) {
	const s = String( t ?? '' );
	if ( s === 'true' ) return '1';
	if ( s === 'false' ) return '0';
	return s;
}

function condEmpty( v ) {
	if ( v === null || v === undefined || v === '' || v === false ) return true;
	if ( Array.isArray( v ) ) return v.length === 0;
	return false;
}

function condContains( v, target ) {
	const t = condTarget( target );
	return Array.isArray( v )
		? v.map( String ).includes( t )
		: condNorm( v ).includes( t );
}

function testRule( rule, values ) {
	const v = values ? values[ rule.field ] : undefined;
	switch ( rule.operator ) {
		case 'empty':
			return condEmpty( v );
		case 'notEmpty':
			return ! condEmpty( v );
		case '!=':
			return condNorm( v ) !== condTarget( rule.value );
		case 'contains':
			return condContains( v, rule.value );
		case '>':
			return parseFloat( v ) > parseFloat( rule.value );
		case '<':
			return parseFloat( v ) < parseFloat( rule.value );
		case '==':
		default:
			return condNorm( v ) === condTarget( rule.value );
	}
}

/**
 * One entry in a condition list: either a rule, or a group with its own list and
 * its own all/any. Which it is, is decided by shape — a group has `conditions`.
 */
function testEntry( entry, values ) {
	if ( entry && Array.isArray( entry.conditions ) ) {
		return testGroup( entry.conditions, entry.logic === 'any', values );
	}
	return testRule( entry, values );
}

/**
 * Combine a list of entries. An empty list passes: a group with nothing in it
 * places no restriction, which is what "no conditions" has always meant.
 */
function testGroup( entries, any, values ) {
	if ( ! entries?.length ) return true;
	for ( const entry of entries ) {
		const pass = testEntry( entry, values );
		if ( any && pass ) return true;
		if ( ! any && ! pass ) return false;
	}
	return ! any;
}

/**
 * Should this field be shown, given its sibling values?
 * `values` is the block's attributes for a top-level field, or the current
 * repeater row for a subfield — conditions always compare against siblings.
 *
 * Groups nest, so `[A AND B] OR [C]` is a two-group list combined with `any`.
 */
export function fieldVisible( field, values ) {
	const rules = field.conditions;
	if ( ! rules?.length ) return true;
	return testGroup( rules, field.conditionsLogic === 'any', values );
}

/**
 * Map a single field definition to a control. Add a `case` here to support a
 * new field type across every block at once.
 *
 * `ctx` carries anything the surrounding screen needs the controls to know. The
 * one flag today is `plainRich`, set on options pages: RichText belongs to the
 * block editor and has no block to attach to there, so those screens get a
 * textarea instead of a control that would throw.
 */
export function renderControl( field, value, onChange, ctx = {} ) {
	const key = field.name;
	const label = field.label || field.name;

	switch ( field.type ) {
		case 'textarea':
			return (
				<TextareaControl key={ key } label={ label } value={ value || '' } onChange={ onChange } />
			);

		case 'rich':
			if ( ctx.plainRich ) {
				return (
					<TextareaControl
						key={ key }
						label={ label }
						help={ __( 'HTML is allowed here.', 'syntaxionblocks' ) }
						value={ value || '' }
						onChange={ onChange }
					/>
				);
			}
			return (
				<div key={ key } className="sb-rich">
					{ label && <div className="sb-field-label">{ label }</div> }
					<div className="sb-rich__field">
						<RichText
							tagName="p"
							placeholder={ label || __( 'Enter text…', 'syntaxionblocks' ) }
							value={ value || '' }
							onChange={ onChange }
						/>
					</div>
				</div>
			);

		case 'toggle':
			return (
				<ToggleControl key={ key } label={ label } checked={ !! value } onChange={ onChange } />
			);

		case 'number':
			return (
				<TextControl
					key={ key }
					type="number"
					label={ label }
					value={ value ?? '' }
					onChange={ ( v ) => onChange( v === '' ? '' : Number( v ) ) }
				/>
			);

		case 'range':
			return (
				<RangeControl
					key={ key }
					label={ label }
					value={ value === '' || value == null ? undefined : Number( value ) }
					min={ field.min == null ? 0 : Number( field.min ) }
					max={ field.max == null ? 100 : Number( field.max ) }
					step={ field.step == null ? 1 : Number( field.step ) }
					onChange={ ( v ) => onChange( v == null ? '' : v ) }
				/>
			);

		case 'email':
			return (
				<TextControl key={ key } type="email" label={ label } value={ value || '' } onChange={ onChange } />
			);

		case 'url':
			return (
				<TextControl key={ key } type="url" label={ label } value={ value || '' } onChange={ onChange } />
			);

		case 'date':
			return (
				<TextControl key={ key } type="date" label={ label } value={ value || '' } onChange={ onChange } />
			);

		case 'color':
			return <ColorField key={ key } label={ label } value={ value } onChange={ onChange } />;

		case 'select':
			return (
				<SelectControl
					key={ key }
					label={ label }
					value={ value || '' }
					options={ field.options || [] }
					onChange={ onChange }
				/>
			);

		case 'radio':
			return (
				<RadioControl
					key={ key }
					label={ label }
					selected={ value || '' }
					options={ field.options || [] }
					onChange={ onChange }
				/>
			);

		case 'checkbox':
			return <CheckboxField key={ key } label={ label } field={ field } value={ value } onChange={ onChange } />;

		case 'image':
			return <ImageControl key={ key } label={ label } value={ value } onChange={ onChange } />;

		case 'file':
			return <FileControl key={ key } label={ label } value={ value } onChange={ onChange } />;

		case 'link':
			return <LinkField key={ key } label={ label } value={ value } onChange={ onChange } />;

		case 'post':
		case 'taxonomy':
		case 'user':
			return (
				<RelationControl
					key={ key }
					label={ label }
					field={ field }
					value={ value }
					onChange={ onChange }
				/>
			);

		case 'text':
		default:
			return (
				<TextControl key={ key } label={ label } value={ value || '' } onChange={ onChange } />
			);
	}
}

/** Display label for a fetched post / term / user record. */
function relLabel( kind, rec ) {
	if ( ! rec ) return '';
	if ( kind === 'post' ) {
		return rec.title?.rendered || rec.title || `#${ rec.id }`;
	}
	return rec.name || `#${ rec.id }`;
}

/**
 * Picker for the relational field types (post / taxonomy / user).
 * Queries the core-data store live, so it always reflects real content.
 */
function RelationControl( { label, field, value, onChange } ) {
	const kind = field.type;
	const multiple = !! field.multiple;
	const [ q, setQ ] = useState( '' );

	const selectedIds = multiple
		? ( Array.isArray( value ) ? value : [] )
		: ( value ? [ value ] : [] );

	const idsKey = selectedIds.join( ',' );
	const typesKey = ( field.postTypes || [] ).join( ',' );

	const data = useSelect(
		( select ) => {
			const core = select( coreStore );
			const args = { per_page: 20 };
			if ( q ) args.search = q;

			let results = [];
			let selected = [];
			let loading = false;

			const pull = ( raw ) => {
				if ( raw === null || raw === undefined ) {
					loading = true;
					return [];
				}
				return raw;
			};

			if ( kind === 'user' ) {
				results = pull( core.getUsers( args ) );
				selected = selectedIds.length
					? core.getUsers( { include: selectedIds, per_page: 100 } ) || []
					: [];
			} else if ( kind === 'taxonomy' ) {
				const tax = field.taxonomy || 'category';
				results = pull( core.getEntityRecords( 'taxonomy', tax, args ) );
				selected = selectedIds.length
					? core.getEntityRecords( 'taxonomy', tax, { include: selectedIds, per_page: 100 } ) || []
					: [];
			} else {
				const types = field.postTypes?.length ? field.postTypes : [ 'post' ];
				types.forEach( ( t ) => {
					results = results.concat( pull( core.getEntityRecords( 'postType', t, args ) ) );
					if ( selectedIds.length ) {
						const s = core.getEntityRecords( 'postType', t, { include: selectedIds, per_page: 100 } );
						if ( s ) selected = selected.concat( s );
					}
				} );
			}

			return { results, selected, loading };
		},
		[ kind, q, idsKey, typesKey, field.taxonomy ]
	);

	const results = data.results || [];
	// Show chips in the order the ids were stored, not the order they came back.
	const byId = {};
	( data.selected || [] ).forEach( ( r ) => { byId[ r.id ] = r; } );
	const chosen = selectedIds.map( ( id ) => byId[ id ] ).filter( Boolean );

	const pick = ( id ) => {
		if ( ! multiple ) return onChange( id );
		if ( selectedIds.includes( id ) ) return;
		onChange( [ ...selectedIds, id ] );
	};
	const unpick = ( id ) =>
		multiple ? onChange( selectedIds.filter( ( x ) => x !== id ) ) : onChange( 0 );

	const available = results.filter( ( r ) => ! selectedIds.includes( r.id ) );
	// A single-value field that already has a pick hides the browser.
	const showBrowser = multiple || ! chosen.length;

	return (
		<div className="sb-rel">
			{ label && <div className="sb-field-label">{ label }</div> }

			{ chosen.length ? (
				<ul className="sb-rel__chosen">
					{ chosen.map( ( rec ) => (
						<li key={ rec.id } className="sb-rel__chip">
							<span className="sb-rel__chip-label">{ relLabel( kind, rec ) }</span>
							<Button
								icon="no-alt"
								size="small"
								label={ __( 'Remove', 'syntaxionblocks' ) }
								onClick={ () => unpick( rec.id ) }
							/>
						</li>
					) ) }
				</ul>
			) : (
				<div className="sb-rel__empty">{ __( 'Nothing selected.', 'syntaxionblocks' ) }</div>
			) }

			{ showBrowser && (
				<>
					<TextControl
						className="sb-rel__search"
						value={ q }
						placeholder={ __( 'Search…', 'syntaxionblocks' ) }
						onChange={ setQ }
					/>
					<ul className="sb-rel__results">
						{ data.loading ? (
							<li className="sb-rel__none">
								<Spinner />
							</li>
						) : available.length === 0 ? (
							<li className="sb-rel__none">{ __( 'No matches.', 'syntaxionblocks' ) }</li>
						) : (
							available.map( ( rec ) => (
								<li key={ rec.id }>
									<button
										type="button"
										className="sb-rel__result"
										onClick={ () => pick( rec.id ) }
									>
										{ relLabel( kind, rec ) }
									</button>
								</li>
							) )
						) }
					</ul>
				</>
			) }
		</div>
	);
}

function ColorField( { label, value, onChange } ) {
	const v = value || '';
	return (
		<div className="sb-color">
			{ label && <div className="sb-field-label">{ label }</div> }
			<div className="sb-color__row">
				<input
					type="color"
					className="sb-color__swatch"
					value={ v || '#000000' }
					onChange={ ( e ) => onChange( e.target.value ) }
				/>
				<TextControl value={ v } placeholder="#000000" onChange={ onChange } />
				{ v && (
					<Button variant="link" isDestructive onClick={ () => onChange( '' ) }>
						{ __( 'Clear', 'syntaxionblocks' ) }
					</Button>
				) }
			</div>
		</div>
	);
}

function CheckboxField( { label, field, value, onChange } ) {
	const selected = Array.isArray( value ) ? value : [];
	const options = field.options || [];
	const toggle = ( val ) =>
		onChange(
			selected.includes( val )
				? selected.filter( ( v ) => v !== val )
				: [ ...selected, val ]
		);
	return (
		<div className="sb-checkbox">
			{ label && <div className="sb-field-label">{ label }</div> }
			{ options.map( ( o ) => (
				<CheckboxControl
					key={ o.value }
					label={ o.label || o.value }
					checked={ selected.includes( o.value ) }
					onChange={ () => toggle( o.value ) }
				/>
			) ) }
		</div>
	);
}

function FileControl( { label, value, onChange } ) {
	return (
		<div className="sb-file">
			{ label && <div className="sb-field-label">{ label }</div> }
			<MediaUploadCheck>
				<MediaUpload
					value={ value?.id }
					onSelect={ ( media ) =>
						onChange( {
							id: media.id,
							url: media.url,
							filename: media.filename || media.title || '',
							mime: media.mime || '',
						} )
					}
					render={ ( { open } ) =>
						value?.url ? (
							<div className="sb-file__chosen">
								<span className="dashicons dashicons-media-default" />
								<span className="sb-file__name">{ value.filename || value.url }</span>
								<Button variant="secondary" size="small" onClick={ open }>
									{ __( 'Replace', 'syntaxionblocks' ) }
								</Button>
								<Button variant="secondary" size="small" isDestructive onClick={ () => onChange( null ) }>
									{ __( 'Remove', 'syntaxionblocks' ) }
								</Button>
							</div>
						) : (
							<button type="button" className="sb-image__placeholder" onClick={ open }>
								<span className="dashicons dashicons-media-default" />
								<span>
									{ label
										? sprintf( __( 'Select %s', 'syntaxionblocks' ), label )
										: __( 'Select file', 'syntaxionblocks' ) }
								</span>
							</button>
						)
					}
				/>
			</MediaUploadCheck>
		</div>
	);
}

function ImageControl( { label, value, onChange } ) {
	return (
		<div className="sb-image">
			{ label && <div className="sb-field-label">{ label }</div> }
			<MediaUploadCheck>
				<MediaUpload
					allowedTypes={ [ 'image' ] }
					value={ value?.id }
					onSelect={ ( media ) =>
						onChange( { id: media.id, url: media.url, alt: media.alt || '' } )
					}
					render={ ( { open } ) =>
						value?.url ? (
							<div className="sb-image__frame">
								<img className="sb-image__img" src={ value.url } alt={ value.alt || '' } />
								<div className="sb-image__overlay">
									<Button variant="secondary" size="small" onClick={ open }>
										{ __( 'Replace', 'syntaxionblocks' ) }
									</Button>
									<Button
										variant="secondary"
										size="small"
										isDestructive
										onClick={ () => onChange( null ) }
									>
										{ __( 'Remove', 'syntaxionblocks' ) }
									</Button>
								</div>
							</div>
						) : (
							<button type="button" className="sb-image__placeholder" onClick={ open }>
								<span className="dashicons dashicons-format-image" />
								<span>
									{ label
										? sprintf( __( 'Select %s', 'syntaxionblocks' ), label )
										: __( 'Select image', 'syntaxionblocks' ) }
								</span>
							</button>
						)
					}
				/>
			</MediaUploadCheck>
		</div>
	);
}


function LinkField( { label, value, onChange } ) {
	const v = value || { url: '', label: '', opensInNewTab: false };
	const set = ( patch ) => onChange( { ...v, ...patch } );

	return (
		<fieldset className="sb-link-control">
			<TextControl label={ `${ label } — URL` } value={ v.url } onChange={ ( url ) => set( { url } ) } />
			<TextControl
				label={ `${ label } — Text` }
				value={ v.label }
				onChange={ ( text ) => set( { label: text } ) }
			/>
			<ToggleControl
				label={ __( 'Open in new tab', 'syntaxionblocks' ) }
				checked={ !! v.opensInNewTab }
				onChange={ ( opensInNewTab ) => set( { opensInNewTab } ) }
			/>
		</fieldset>
	);
}
