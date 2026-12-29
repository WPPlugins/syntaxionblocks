/**
 * SyntaxionBlocks admin — field-builder app (prebuilt, no-transpile).
 *
 * A single React app that CRUDs admin-defined blocks and options pages through
 * the syntaxionblocks/v1 REST routes. Written against the global wp.* objects so it
 * runs with no toolchain, exactly like build/index.js.
 *
 * The screen is three panes: a list rail, the field canvas, and a right
 * inspector. A field's settings open in the inspector rather than expanding
 * inside the list, so editing one field no longer moves the others around.
 *
 * Containers are entered rather than nested visually: a repeater row, or a
 * layout of a flexible field, opens its own fields in the canvas with a
 * breadcrumb back out. `path` is that trail — see fieldsAtPath() — which is why
 * a level five deep looks and behaves exactly like the top one.
 */
( function ( wp, data ) {
	'use strict';

	var el = wp.element.createElement;
	var Fragment = wp.element.Fragment;
	var useState = wp.element.useState;
	var useEffect = wp.element.useEffect;
	var useRef = wp.element.useRef;
	var apiFetch = wp.apiFetch;
	var __ = wp.i18n.__;
	var _n = wp.i18n._n;
	var sprintf = wp.i18n.sprintf;
	var c = wp.components;

	apiFetch.use( apiFetch.createNonceMiddleware( data.nonce ) );

	var FIELD_TYPES = data.fieldTypes || [];
	var CATEGORIES = data.categories || [];
	var TYPE_ICONS = data.typeIcons || {};
	var POST_TYPES = data.postTypes || [];
	var TAXONOMIES = data.taxonomies || [];
	var CONDITION_OPS = data.conditionOps || [];

	/* Edition. The WordPress.org build ships without repeaters, flexible
	   content, galleries and options pages — absent, not hidden:
	   bin/build-plugin.sh deletes every @pro block in this file. The builder
	   offers only the field types it has, and says in one plain line under
	   the type picker that the separate Pro plugin contains the others. */
	var IS_FREE = data.edition === 'free';
	var PRO_URL = data.proUrl || 'https://syntaxionblocks.com/';
	var VERSION = data.version || '';
	// Operators that compare against nothing — the value input is hidden.
	var VALUELESS_OPS = [ 'empty', 'notEmpty' ];
	// Mirrors Rest::MAX_NESTING / Rest::MAX_CONDITION_DEPTH — the server enforces
	// both, and the builder stops offering what the server would refuse.
	var MAX_NESTING = data.maxNesting || 5;
	var MAX_COND_DEPTH = 5;
	var TEXTISH = [ 'text', 'textarea', 'rich', 'email', 'url', 'date', 'color' ];

	function typeIcon( type ) {
		return TYPE_ICONS[ type ] || 'block-default';
	}
	/** A block's icon mirrors the server rule: icon of the first field's type. */
	function deriveIcon( fields ) {
		return fields && fields.length ? typeIcon( fields[ 0 ].type ) : 'block-default';
	}
	function typeLabel( type ) {
		for ( var i = 0; i < FIELD_TYPES.length; i++ ) {
			if ( FIELD_TYPES[ i ].value === type ) return FIELD_TYPES[ i ].label;
		}
		return type;
	}
	/** "4 fields" — used in the rail, the canvas and the subfield panels. */
	function fieldCountLabel( n ) {
		/* translators: %d: number of fields. */
		return sprintf( _n( '%d field', '%d fields', n, 'syntaxionblocks' ), n );
	}

	var keySeq = 0;
	function nextKey() {
		keySeq += 1;
		return 'k' + keySeq;
	}

	function slugify( s ) {
		return String( s || '' )
			.toLowerCase()
			.replace( /[^a-z0-9]+/g, '-' )
			.replace( /^-+|-+$/g, '' );
	}
	/** Slugify into a PHP-array-key shape (underscores, not dashes). */
	function keyify( s ) {
		return slugify( s ).replace( /-/g, '_' );
	}

	function icon( name, extra ) {
		return el( 'span', Object.assign(
			{ className: 'dashicons dashicons-' + name, 'aria-hidden': 'true' },
			extra || {}
		) );
	}

	/* ---- resizable panes ------------------------------------------------- */

	/*
	 * The rail and the inspector can be dragged wider or narrower. Widths are a
	 * per-browser convenience, kept in localStorage — which can be missing or
	 * throw (private windows, blocked storage), so every access is guarded and
	 * the defaults always work without it.
	 */
	var PANE_LIMITS = {
		rail: { def: 244, min: 180, max: 480 },
		insp: { def: 320, min: 260, max: 640 },
	};
	var PANE_STORE = 'syntaxionblocks.paneWidths';
	// The canvas is what the panes squeeze, so it keeps at least this much.
	var CANVAS_MIN = 420;

	function clampPane( which, w ) {
		var lim = PANE_LIMITS[ which ];
		return Math.round( Math.min( lim.max, Math.max( lim.min, w ) ) );
	}

	function loadPaneWidths() {
		var out = { rail: PANE_LIMITS.rail.def, insp: PANE_LIMITS.insp.def };
		try {
			var saved = JSON.parse( window.localStorage.getItem( PANE_STORE ) || '{}' );
			[ 'rail', 'insp' ].forEach( function ( k ) {
				if ( typeof saved[ k ] === 'number' ) out[ k ] = clampPane( k, saved[ k ] );
			} );
		} catch ( e ) {}
		return out;
	}

	function savePaneWidths( widths ) {
		try {
			window.localStorage.setItem( PANE_STORE, JSON.stringify( widths ) );
		} catch ( e ) {}
	}

	/**
	 * A drag handle on one edge of a pane. `edge` is the side it sits on: the
	 * rail's handle is on its right, so dragging right widens it; the
	 * inspector's is on its left, so dragging left does.
	 */
	function PaneResizer( props ) {
		var sign = props.edge === 'right' ? 1 : -1;
		var lim = PANE_LIMITS[ props.which ];

		function onPointerDown( e ) {
			if ( e.button !== 0 ) return;
			e.preventDefault();
			var handle = e.currentTarget;
			var startX = e.clientX;
			var startW = props.width;
			handle.setPointerCapture( e.pointerId );
			document.body.classList.add( 'sb-is-resizing' );

			function move( ev ) {
				props.onChange( startW + sign * ( ev.clientX - startX ) );
			}
			function up( ev ) {
				handle.releasePointerCapture( ev.pointerId );
				handle.removeEventListener( 'pointermove', move );
				handle.removeEventListener( 'pointerup', up );
				handle.removeEventListener( 'pointercancel', up );
				document.body.classList.remove( 'sb-is-resizing' );
				props.onDone();
			}
			handle.addEventListener( 'pointermove', move );
			handle.addEventListener( 'pointerup', up );
			handle.addEventListener( 'pointercancel', up );
		}

		function onKeyDown( e ) {
			var step = e.shiftKey ? 64 : 16;
			var next = null;
			if ( e.key === 'ArrowLeft' ) next = props.width - sign * step;
			else if ( e.key === 'ArrowRight' ) next = props.width + sign * step;
			else if ( e.key === 'Home' ) next = lim.min;
			else if ( e.key === 'End' ) next = lim.max;
			if ( next == null ) return;
			e.preventDefault();
			props.onChange( next );
			props.onDone();
		}

		return el( 'div', {
			className: 'sb-resizer sb-resizer--' + props.edge,
			role: 'separator',
			tabIndex: 0,
			'aria-orientation': 'vertical',
			'aria-label': props.label,
			'aria-valuenow': props.width,
			'aria-valuemin': lim.min,
			'aria-valuemax': lim.max,
			title: __( 'Drag to resize. Double-click to reset.', 'syntaxionblocks' ),
			onPointerDown: onPointerDown,
			onKeyDown: onKeyDown,
			onDoubleClick: function () { props.onChange( lim.def ); props.onDone(); },
		} );
	}

	/* ---- field/block factories ----------------------------------------- */

	function newField( type ) {
		return {
			_key: nextKey(),
			name: '',
			label: '',
			type: type || 'text',
			default: '',
			options: [],
			subfields: [],
			rowLabel: '',
			min: '',
			max: '',
			step: '',
			layout: 'block',
			postTypes: [ 'post' ],
			taxonomy: TAXONOMIES.length ? TAXONOMIES[ 0 ].value : 'category',
			multiple: false,
			layouts: [],
			conditions: [],
			conditionsLogic: 'all',
		};
	}

	/** A key as the server will store it (PHP's sanitize_key()). */
	function storedKey( name ) {
		return String( name || '' ).toLowerCase().replace( /[^a-z0-9_\-]/g, '' );
	}

	/**
	 * The first thing in a field tree that the server would silently drop on
	 * save, or null. Rest::sanitize_fields() skips a field with no name and
	 * Rest::sanitize_layouts() a layout with no key or a repeated one, taking
	 * their subfields with them — so a save that went ahead would report
	 * success and quietly lose work. Returns where it is (a path and a field
	 * index, ready to navigate to) and what to say.
	 */
	function findUnsaveable( fields, path ) {
		path = path || [];
		for ( var i = 0; i < ( fields || [] ).length; i++ ) {
			var f = fields[ i ];
			if ( ! storedKey( f.name ) ) {
				return {
					path: path, sel: i,
					message: f.label
						/* translators: %s: the field's label. */
						? sprintf( __( 'The field "%s" needs a name before it can be saved.', 'syntaxionblocks' ), f.label )
						: __( 'A field has no label or name. Give it one, or remove it, before saving.', 'syntaxionblocks' ),
				};
			}
			var fieldLabel = f.label || f.name;
			if ( f.type === 'flexible' ) {
				var seen = {};
				var layouts = f.layouts || [];
				for ( var j = 0; j < layouts.length; j++ ) {
					var key = storedKey( layouts[ j ].name );
					if ( ! key || seen[ key ] ) {
						return {
							path: path, sel: i,
							message: ! key
								/* translators: %s: the flexible content field's label. */
								? sprintf( __( 'A layout in "%s" has no key. Give it one before saving, or its fields will not be kept.', 'syntaxionblocks' ), fieldLabel )
								/* translators: 1: a layout key. 2: the flexible content field's label. */
								: sprintf( __( 'Two layouts in "%2$s" share the key "%1$s". Each layout needs its own key.', 'syntaxionblocks' ), key, fieldLabel ),
						};
					}
					seen[ key ] = true;
					var inLayout = findUnsaveable( layouts[ j ].subfields, path.concat( [ { field: i, layout: j } ] ) );
					if ( inLayout ) return inLayout;
				}
			} else if ( f.type === 'repeater' ) {
				var inRows = findUnsaveable( f.subfields, path.concat( [ { field: i } ] ) );
				if ( inRows ) return inRows;
			}
		}
		return null;
	}

	/**
	 * A condition entry is a rule or a group of entries. Both get a client key so
	 * React can track them across edits; groups recurse.
	 */
	function hydrateCondition( r ) {
		if ( r && Array.isArray( r.conditions ) ) {
			return {
				_key: nextKey(),
				logic: r.logic === 'any' ? 'any' : 'all',
				conditions: r.conditions.map( hydrateCondition ),
			};
		}
		return {
			_key: nextKey(),
			field: ( r && r.field ) || '',
			operator: ( r && r.operator ) || '==',
			value: r && r.value != null ? r.value : '',
		};
	}

	/**
	 * Strip client-only keys on the way to REST, and drop what isn't usable: a
	 * rule with no field chosen, and any group left empty by that pruning. An
	 * empty group would match everything, which is never what someone half-way
	 * through building one meant.
	 */
	function serializeConditions( list ) {
		var out = [];
		( list || [] ).forEach( function ( r ) {
			if ( r && Array.isArray( r.conditions ) ) {
				var nested = serializeConditions( r.conditions );
				if ( nested.length ) {
					out.push( { logic: r.logic === 'any' ? 'any' : 'all', conditions: nested } );
				}
				return;
			}
			if ( r && r.field ) {
				out.push( { field: r.field, operator: r.operator, value: r.value } );
			}
		} );
		return out;
	}

	function hydrateField( f ) {
		return {
			_key: nextKey(),
			name: f.name || '',
			label: f.label || '',
			type: f.type || 'text',
			default: f.default == null ? '' : f.default,
			options: ( f.options || [] ).map( function ( o ) {
				return { _key: nextKey(), value: o.value || '', label: o.label || '' };
			} ),
			subfields: ( f.subfields || [] ).map( hydrateField ),
			rowLabel: f.rowLabel || '',
			min: f.min == null ? '' : f.min,
			max: f.max == null ? '' : f.max,
			step: f.step == null ? '' : f.step,
			layout: f.layout || 'block',
			postTypes: ( f.postTypes && f.postTypes.length ) ? f.postTypes : [ 'post' ],
			taxonomy: f.taxonomy || ( TAXONOMIES.length ? TAXONOMIES[ 0 ].value : 'category' ),
			multiple: !! f.multiple,
			layouts: ( f.layouts || [] ).map( function ( l ) {
				return {
					_key: nextKey(),
					name: l.name || '',
					label: l.label || '',
					subfields: ( l.subfields || [] ).map( hydrateField ),
				};
			} ),
			conditions: ( f.conditions || [] ).map( hydrateCondition ),
			conditionsLogic: f.conditionsLogic === 'any' ? 'any' : 'all',
		};
	}

	function blankBlock() {
		return {
			_id: null,
			slug: '',
			title: '',
			description: '',
			icon: 'block-default',
			category: CATEGORIES.length ? CATEGORIES[ 0 ].value : 'widgets',
			supports: { align: false, anchor: false },
			fields: [],
			_conflict: false,
		};
	}

	function hydrateBlock( b ) {
		var supports = b.supports || {};
		return {
			_id: b._id || null,
			slug: b.slug || '',
			title: b.title || '',
			description: b.description || '',
			icon: b.icon || 'block-default',
			category: b.category || 'widgets',
			supports: {
				align: !! supports.align,
				anchor: !! supports.anchor,
			},
			fields: ( b.fields || [] ).map( hydrateField ),
			_conflict: !! b._conflict,
		};
	}

	/** Strip client-only keys before sending to REST. */
	function serializeField( f ) {
		var out = { name: f.name, label: f.label, type: f.type };
		if ( f.type === 'select' || f.type === 'radio' ) {
			out.options = f.options.map( function ( o ) {
				return { value: o.value, label: o.label };
			} );
			if ( f.default !== '' ) out.default = f.default;
		} else if ( f.type === 'checkbox' ) {
			out.options = f.options.map( function ( o ) {
				return { value: o.value, label: o.label };
			} );
		} else if ( f.type === 'range' ) {
			if ( f.min !== '' ) out.min = f.min;
			if ( f.max !== '' ) out.max = f.max;
			if ( f.step !== '' ) out.step = f.step;
			if ( f.default !== '' ) out.default = f.default;
		} else if ( f.type === 'post' ) {
			out.postTypes = f.postTypes && f.postTypes.length ? f.postTypes : [ 'post' ];
			out.multiple = !! f.multiple;
		} else if ( f.type === 'taxonomy' ) {
			out.taxonomy = f.taxonomy;
			out.multiple = !! f.multiple;
		} else if ( f.type === 'user' ) {
			out.multiple = !! f.multiple;
		} else if ( f.type === 'toggle' ) {
			out.default = !! f.default;
		} else if ( f.type === 'number' ) {
			if ( f.default !== '' ) out.default = f.default;
		} else if ( f.type === 'image' || f.type === 'file' || f.type === 'link' ) {
			// object value, no scalar default
		} else if ( f.default !== '' ) {
			out.default = f.default;
		}

		// Conditional logic applies to every type, and may be nested groups.
		var rules = serializeConditions( f.conditions );
		if ( rules.length ) {
			out.conditions = rules;
			out.conditionsLogic = f.conditionsLogic === 'any' ? 'any' : 'all';
		}

		return out;
	}

	function serializeBlock( b ) {
		// Note: icon is intentionally omitted — the server derives it from the fields.
		return {
			slug: b.slug,
			title: b.title,
			description: b.description,
			category: b.category,
			supports: { align: !! b.supports.align, anchor: !! b.supports.anchor },
			fields: b.fields.map( serializeField ),
		};
	}

	/* ---- small list helpers -------------------------------------------- */

	function move( arr, i, delta ) {
		var j = i + delta;
		if ( j < 0 || j >= arr.length ) return arr;
		var next = arr.slice();
		var tmp = next[ i ];
		next[ i ] = next[ j ];
		next[ j ] = tmp;
		return next;
	}

	/** A name not already used by a sibling, so a copy doesn't shadow its source. */
	function uniqueName( base, siblings ) {
		var taken = {};
		( siblings || [] ).forEach( function ( s ) { taken[ s.name ] = true; } );
		if ( ! taken[ base ] ) return base;
		var i = 2;
		while ( taken[ base + '_' + i ] ) i += 1;
		return base + '_' + i;
	}

	/**
	 * A deep copy of a field, keys and all. Round-tripping through the REST shape
	 * is the cheapest correct clone: it is the same pair of functions a save and
	 * reload would run, so a copy can't carry client state its source didn't.
	 */
	function duplicateField( f, siblings ) {
		var copy = hydrateField( serializeField( f ) );
		copy.name = uniqueName( ( f.name || 'field' ) + '_copy', siblings );
		if ( f.label ) {
			/* translators: %s: the label of the field being copied. */
			copy.label = sprintf( __( '%s (copy)', 'syntaxionblocks' ), f.label );
		}
		return copy;
	}

	/* ---- drilling into containers --------------------------------------- */

	/*
	 * A `path` is the trail from the document's own fields down to the list the
	 * canvas is showing. Each step names a field by index, and — for a flexible
	 * field — which of its layouts was entered:
	 *
	 *   []                                     the block's own fields
	 *   [ { field: 3 } ]                       the subfields of field 3
	 *   [ { field: 3 }, { field: 0, layout: 1 } ]   layout 1 of subfield 0
	 *
	 * The depth of a level equals the path length, which is the same number the
	 * server counts in Rest::sanitize_fields(), so MAX_NESTING means the same
	 * thing on both sides.
	 */

	function childrenOf( f, layoutIndex ) {
		if ( ! f ) return [];
		if ( layoutIndex != null ) {
			var l = ( f.layouts || [] )[ layoutIndex ];
			return l ? ( l.subfields || [] ) : [];
		}
		return f.subfields || [];
	}

	/** The field list at `path`, or [] if the path no longer resolves. */
	function fieldsAtPath( fields, path ) {
		var here = fields || [];
		for ( var i = 0; i < path.length; i++ ) {
			var step = path[ i ];
			var f = here[ step.field ];
			if ( ! f ) return [];
			here = childrenOf( f, step.layout );
		}
		return here;
	}

	/** A copy of `fields` with the list at `path` replaced by `next`. */
	function replaceAtPath( fields, path, next ) {
		if ( ! path.length ) return next;
		var step = path[ 0 ];
		var rest = path.slice( 1 );
		var out = ( fields || [] ).slice();
		var f = out[ step.field ];
		if ( ! f ) return fields;

		if ( step.layout != null ) {
			var layouts = ( f.layouts || [] ).slice();
			var l = layouts[ step.layout ];
			if ( ! l ) return fields;
			layouts[ step.layout ] = Object.assign( {}, l, {
				subfields: replaceAtPath( l.subfields || [], rest, next ),
			} );
			out[ step.field ] = Object.assign( {}, f, { layouts: layouts } );
		} else {
			out[ step.field ] = Object.assign( {}, f, {
				subfields: replaceAtPath( f.subfields || [], rest, next ),
			} );
		}
		return out;
	}

	/** One entry per path step, for the breadcrumb. */
	function crumbTrail( fields, path ) {
		var out = [];
		var here = fields || [];
		for ( var i = 0; i < path.length; i++ ) {
			var step = path[ i ];
			var f = here[ step.field ];
			if ( ! f ) break;
			var label = f.label || f.name || __( '(unnamed field)', 'syntaxionblocks' );
			var sub = '';
			var key = '';
			if ( step.layout != null ) {
				// Always say which layout, even an unnamed one: without it the
				// trail reads the same as the flexible field's own level, and
				// entering a layout looks like it went nowhere.
				var l = ( f.layouts || [] )[ step.layout ];
				sub = ( l && ( l.label || l.name ) ) || __( '(unnamed layout)', 'syntaxionblocks' );
				key = ( l && l.name ) || '';
			}
			out.push( { label: label, sub: sub, index: step.field, layout: step.layout, layoutKey: key } );
			here = childrenOf( f, step.layout );
		}
		return out;
	}

	/* ---- moving a field to another level -------------------------------- */

	function isContainer( f ) {
		return !! f && ( f.type === 'repeater' || f.type === 'flexible' );
	}

	/**
	 * How many levels of containers a field brings with it: -1 for a plain
	 * field, 0 for a container holding no containers, 1 for one holding a
	 * container, and so on. A field can sit at depth `d` only if
	 * d + reach < MAX_NESTING — the same rule canNest applies to a new one.
	 */
	function containerReach( f ) {
		if ( ! isContainer( f ) ) return -1;
		var lists = f.type === 'flexible'
			? ( f.layouts || [] ).map( function ( l ) { return l.subfields || []; } )
			: [ f.subfields || [] ];
		var deepest = -1;
		lists.forEach( function ( list ) {
			list.forEach( function ( s ) { deepest = Math.max( deepest, containerReach( s ) ); } );
		} );
		return deepest + 1;
	}

	function fitsAtDepth( f, d ) {
		var reach = containerReach( f );
		return reach < 0 || d + reach < MAX_NESTING;
	}

	function samePath( a, b ) {
		if ( a.length !== b.length ) return false;
		for ( var i = 0; i < a.length; i++ ) {
			if ( a[ i ].field !== b[ i ].field ) return false;
			if ( ( a[ i ].layout == null ? null : a[ i ].layout ) !== ( b[ i ].layout == null ? null : b[ i ].layout ) ) return false;
		}
		return true;
	}

	/** Whether `path` still names a list (fieldsAtPath() can't tell "gone" from "empty"). */
	function pathResolves( fields, path ) {
		var here = fields || [];
		for ( var i = 0; i < path.length; i++ ) {
			var f = here[ path[ i ].field ];
			if ( ! isContainer( f ) ) return false;
			if ( path[ i ].layout != null ) {
				if ( f.type !== 'flexible' || ! ( f.layouts || [] )[ path[ i ].layout ] ) return false;
			} else if ( f.type !== 'repeater' ) {
				return false;
			}
			here = childrenOf( f, path[ i ].layout );
		}
		return true;
	}

	/**
	 * Move field `i` of the list at `from` into the list at `to`. Returns the new
	 * field tree and what happened, or null if the move isn't allowed: into
	 * itself, past MAX_NESTING, or to somewhere that doesn't exist.
	 *
	 * Moving up to an ancestor's level puts the field just after the container
	 * it came out of — the place an "outdent" would leave it. Anywhere else it
	 * goes on the end. Neither shifts the index of any list on the way down to
	 * `from`, so a canvas pointed at `from` stays pointed at it.
	 */
	function moveAcross( fields, from, i, to ) {
		var source = fieldsAtPath( fields, from );
		var f = source[ i ];
		if ( ! f || samePath( from, to ) ) return null;
		if ( ! fitsAtDepth( f, to.length ) ) return null;

		// Removing field i shifts its later siblings, which `to` may pass through.
		var k = from.length;
		var dest = to.map( function ( s ) { return Object.assign( {}, s ); } );
		var throughSource = to.length > k && samePath( to.slice( 0, k ), from );
		if ( throughSource ) {
			if ( to[ k ].field === i ) return null; // into its own subtree
			if ( to[ k ].field > i ) dest[ k ].field -= 1;
		}

		var without = replaceAtPath( fields, from, source.filter( function ( _, idx ) { return idx !== i; } ) );
		if ( ! pathResolves( without, dest ) ) return null;
		var target = fieldsAtPath( without, dest );

		// Two siblings with one key would read and write the same value.
		var moved = f;
		var renamed = false;
		var taken = target.some( function ( s ) { return storedKey( s.name ) && storedKey( s.name ) === storedKey( f.name ); } );
		if ( taken ) {
			moved = Object.assign( {}, f, { name: uniqueName( f.name, target ) } );
			renamed = true;
		}

		var at = target.length;
		if ( dest.length < k && samePath( dest, from.slice( 0, dest.length ) ) ) {
			at = from[ dest.length ].field + 1;
		}
		var nextList = target.slice();
		nextList.splice( at, 0, moved );

		return {
			fields: replaceAtPath( without, dest, nextList ),
			field: moved,
			renamed: renamed,
		};
	}

	/**
	 * Every level a field could be moved to, in document order, labelled with
	 * its trail. Leaves out the level it is on, its own insides, and anywhere
	 * it would push a container past MAX_NESTING.
	 */
	function moveTargets( fields, from, i, rootLabel ) {
		var f = fieldsAtPath( fields, from )[ i ];
		var out = [];
		if ( ! f ) return out;

		function add( p, trail ) {
			if ( ! samePath( p, from ) && fitsAtDepth( f, p.length ) ) {
				out.push( { path: p, label: trail.join( ' › ' ) } );
			}
		}
		function walk( list, p, trail ) {
			list.forEach( function ( s, idx ) {
				if ( idx === i && samePath( p, from ) ) return;
				var name = s.label || s.name || __( '(unnamed field)', 'syntaxionblocks' );
				if ( s.type === 'repeater' ) {
					var q = p.concat( [ { field: idx } ] );
					add( q, trail.concat( [ name ] ) );
					walk( s.subfields || [], q, trail.concat( [ name ] ) );
				} else if ( s.type === 'flexible' ) {
					( s.layouts || [] ).forEach( function ( l, j ) {
						var lq = p.concat( [ { field: idx, layout: j } ] );
						var lt = trail.concat( [ name + ' · ' + ( l.label || l.name || __( '(unnamed layout)', 'syntaxionblocks' ) ) ] );
						add( lq, lt );
						walk( l.subfields || [], lq, lt );
					} );
				}
			} );
		}

		add( [], [ rootLabel ] );
		walk( fields || [], [], [ rootLabel ] );
		return out;
	}

	/* ---- option rows (select / radio / checkbox) ------------------------ */

	function OptionsEditor( props ) {
		var options = props.value || [];

		function update( i, patch ) {
			var next = options.slice();
			next[ i ] = Object.assign( {}, next[ i ], patch );
			props.onChange( next );
		}
		function add() {
			props.onChange( options.concat( [ { _key: nextKey(), value: '', label: '' } ] ) );
		}
		function remove( i ) {
			props.onChange( options.filter( function ( _, idx ) { return idx !== i; } ) );
		}

		return el( 'div', { className: 'sb-panel' },
			el( 'div', { className: 'sb-panel__head' },
				el( 'span', { className: 'sb-eyebrow' }, __( 'Options', 'syntaxionblocks' ) ) ),
			options.length === 0
				? el( 'div', { className: 'sb-subrow__empty' }, __( 'No options yet.', 'syntaxionblocks' ) )
				: null,
			options.map( function ( o, i ) {
				return el( 'div', { key: o._key, className: 'sb-optrow' },
					el( c.TextControl, {
						label: __( 'Value', 'syntaxionblocks' ),
						value: o.value,
						onChange: function ( v ) { update( i, { value: v } ); },
					} ),
					el( c.TextControl, {
						label: __( 'Label', 'syntaxionblocks' ),
						value: o.label,
						onChange: function ( v ) { update( i, { label: v } ); },
					} ),
					el( c.Button, {
						icon: 'trash', isDestructive: true, size: 'small',
						label: __( 'Remove option', 'syntaxionblocks' ),
						onClick: function () { remove( i ); },
					} )
				);
			} ),
			el( 'button', {
				type: 'button', className: 'sb-btn sb-btn--dashed sb-btn--sm sb-btn--block',
				onClick: add,
			}, __( 'Add option', 'syntaxionblocks' ) )
		);
	}

	/* ---- conditional logic editor --------------------------------------- */

	function newRule( siblings ) {
		return {
			_key: nextKey(),
			field: siblings.length ? siblings[ 0 ].name : '',
			operator: '==',
			value: '',
		};
	}

	function newGroup( siblings ) {
		return { _key: nextKey(), logic: 'all', conditions: [ newRule( siblings ) ] };
	}

	/**
	 * One list of condition entries combined by a single all/any, and the editor
	 * for it. An entry is a rule or a nested group with its own all/any, so this
	 * component renders itself one level down to build `[A AND B] OR [C]`.
	 */
	function ConditionList( props ) {
		var entries = props.value || [];
		var siblings = props.siblings || [];
		var depth = props.depth || 0;

		var fieldOptions = [ { value: '', label: __( '— choose a field —', 'syntaxionblocks' ) } ].concat(
			siblings.map( function ( s ) {
				return { value: s.name, label: ( s.label || s.name ) + ' (' + s.name + ')' };
			} )
		);

		function replace( i, val ) {
			var next = entries.slice();
			next[ i ] = val;
			props.onChange( next );
		}
		function update( i, patch ) {
			replace( i, Object.assign( {}, entries[ i ], patch ) );
		}
		function remove( i ) {
			props.onChange( entries.filter( function ( _, idx ) { return idx !== i; } ) );
		}

		var children = [];

		if ( entries.length ) {
			children.push( el( c.SelectControl, {
				key: 'logic',
				label: depth === 0
					? __( 'Show this field when', 'syntaxionblocks' )
					: __( 'Within this group', 'syntaxionblocks' ),
				value: props.logic || 'all',
				options: [
					{ value: 'all', label: __( 'all rules match', 'syntaxionblocks' ) },
					{ value: 'any', label: __( 'any rule matches', 'syntaxionblocks' ) },
				],
				onChange: props.onLogicChange,
			} ) );
		} else if ( depth > 0 ) {
			children.push( el( 'p', { key: 'empty', className: 'sb-modal__note' },
				__( 'This group is empty, so it will be dropped when you save.', 'syntaxionblocks' ) ) );
		}

		entries.forEach( function ( entry, i ) {
			if ( entry && Array.isArray( entry.conditions ) ) {
				children.push( el( 'div', { key: entry._key || i, className: 'sb-group' },
					el( 'div', { className: 'sb-group__head' },
						el( 'span', { className: 'sb-group__label' }, __( 'Group', 'syntaxionblocks' ) ),
						el( c.Button, {
							icon: 'trash', isDestructive: true, size: 'small',
							label: __( 'Remove group', 'syntaxionblocks' ),
							onClick: function () { remove( i ); },
						} )
					),
					el( ConditionList, {
						value: entry.conditions,
						logic: entry.logic,
						siblings: siblings,
						depth: depth + 1,
						onChange: function ( next ) { update( i, { conditions: next } ); },
						onLogicChange: function ( v ) { update( i, { logic: v } ); },
					} )
				) );
				return;
			}

			var valueless = VALUELESS_OPS.indexOf( entry.operator ) !== -1;
			children.push( el( 'div', { key: entry._key || i, className: 'sb-rule' },
				el( 'div', { className: 'sb-rule__head' },
					el( 'span', { className: 'sb-rule__label' },
						/* translators: %d: position of this rule in the list. */
						sprintf( __( 'Rule %d', 'syntaxionblocks' ), i + 1 ) ),
					el( c.Button, {
						icon: 'trash', isDestructive: true, size: 'small',
						label: __( 'Remove rule', 'syntaxionblocks' ),
						onClick: function () { remove( i ); },
					} )
				),
				el( 'div', { className: 'sb-rule__body' },
					el( c.SelectControl, {
						label: __( 'Field', 'syntaxionblocks' ),
						hideLabelFromVision: true,
						value: entry.field,
						options: fieldOptions,
						onChange: function ( v ) { update( i, { field: v } ); },
					} ),
					el( 'div', { className: 'sb-rule__pair' },
						el( c.SelectControl, {
							label: __( 'Is', 'syntaxionblocks' ),
							hideLabelFromVision: true,
							value: entry.operator,
							options: CONDITION_OPS,
							onChange: function ( v ) { update( i, { operator: v } ); },
						} ),
						valueless
							? el( 'div', { className: 'sb-rule__novalue' }, '—' )
							: el( c.TextControl, {
								label: __( 'Value', 'syntaxionblocks' ),
								hideLabelFromVision: true,
								value: entry.value,
								onChange: function ( v ) { update( i, { value: v } ); },
							} )
					)
				)
			) );
		} );

		children.push( el( 'div', { key: 'add', className: 'sb-logic__actions' },
			el( 'button', {
				type: 'button', className: 'sb-btn sb-btn--sm',
				onClick: function () { props.onChange( entries.concat( [ newRule( siblings ) ] ) ); },
			}, __( 'Add rule', 'syntaxionblocks' ) ),
			depth + 1 < MAX_COND_DEPTH
				? el( 'button', {
					type: 'button', className: 'sb-btn sb-btn--dashed sb-btn--sm',
					onClick: function () { props.onChange( entries.concat( [ newGroup( siblings ) ] ) ); },
				}, __( 'Add group', 'syntaxionblocks' ) )
				: null
		) );

		return el( 'div', null, children );
	}

	/**
	 * The inspector's Logic tab for one field. Rules may only reference sibling
	 * fields — other fields at the same level, in the same container.
	 */
	function LogicPanel( props ) {
		var siblings = ( props.siblings || [] ).filter( function ( s ) { return s.name; } );
		var rules = props.value || [];

		if ( ! siblings.length ) {
			return el( 'div', null,
				el( 'p', { className: 'sb-logic__intro' }, props.intro ),
				el( 'div', { className: 'sb-logic__empty' },
					el( 'div', { className: 'sb-logic__empty-title' }, __( 'Always shown', 'syntaxionblocks' ) ),
					el( 'div', { className: 'sb-logic__empty-note' },
						__( 'Add another field alongside this one first — a rule compares against a sibling field.', 'syntaxionblocks' ) )
				)
			);
		}

		if ( ! rules.length ) {
			return el( 'div', null,
				el( 'p', { className: 'sb-logic__intro' }, props.intro ),
				el( 'div', { className: 'sb-logic__empty' },
					el( 'div', { className: 'sb-logic__empty-title' }, __( 'Always shown', 'syntaxionblocks' ) ),
					el( 'div', { className: 'sb-logic__empty-note' },
						__( 'No conditions on this field yet.', 'syntaxionblocks' ) ),
					el( 'button', {
						type: 'button', className: 'sb-btn sb-btn--sm',
						onClick: function () { props.onChange( [ newRule( siblings ) ] ); },
					}, __( 'Add rule', 'syntaxionblocks' ) )
				)
			);
		}

		return el( 'div', null,
			el( 'p', { className: 'sb-logic__intro' }, props.intro ),
			el( ConditionList, {
				value: rules,
				logic: props.logic,
				siblings: siblings,
				depth: 0,
				onChange: props.onChange,
				onLogicChange: props.onLogicChange,
			} )
		);
	}

	/* ---- one row in the canvas ------------------------------------------ */

	function FieldRow( props ) {
		var f = props.value;

		function stop( fn ) {
			return function ( e ) {
				e.stopPropagation();
				fn();
			};
		}

		// Reordering by keyboard, so the drag handle isn't the only way.
		function onKeyDown( e ) {
			if ( e.key === 'ArrowUp' ) {
				e.preventDefault();
				props.onMove( -1 );
			} else if ( e.key === 'ArrowDown' ) {
				e.preventDefault();
				props.onMove( 1 );
			}
		}

		var label = f.label || f.name || __( '(unnamed field)', 'syntaxionblocks' );

		return el( 'div', {
			className: 'sb-row' + ( props.selected ? ' is-selected' : '' ),
			onClick: props.onSelect,
		},
			el( 'button', {
				type: 'button',
				className: 'sb-row__drag',
				'aria-label': __( 'Reorder this field — drag, or use the up and down arrow keys. Drag onto a repeater or layout to move it inside, or onto the path above to move it out.', 'syntaxionblocks' ),
				title: __( 'Drag to reorder, or onto a repeater, layout or the path above to move it', 'syntaxionblocks' ),
				onKeyDown: onKeyDown,
				onClick: function ( e ) { e.stopPropagation(); },
				onPointerDown: props.onDragDown,
				onPointerMove: props.onDragMove,
				onPointerUp: props.onDragUp,
				onPointerCancel: props.onDragCancel,
			}, icon( 'move' ) ),

			el( 'span', { className: 'sb-row__chip', 'data-type': f.type },
				icon( typeIcon( f.type ) ) ),

			el( 'button', {
				type: 'button',
				className: 'sb-row__main',
				onClick: stop( props.onSelect ),
				'aria-current': props.selected ? 'true' : null,
			},
				el( 'span', { className: 'sb-row__label' }, label ),
				f.name ? el( 'code', { className: 'sb-row__key' }, f.name ) : null,
				( f.conditions && f.conditions.length )
					? el( 'span', {
						className: 'sb-row__if',
						title: __( 'This field is shown conditionally', 'syntaxionblocks' ),
					}, __( 'IF', 'syntaxionblocks' ) )
					: null
			),

			el( 'span', { className: 'sb-row__type' }, typeLabel( f.type ) ),

			el( 'span', { className: 'sb-row__tools' },
				props.onEnter
					? el( 'button', {
						type: 'button', className: 'sb-btn sb-btn--icon',
						title: __( 'Edit subfields', 'syntaxionblocks' ),
						'aria-label': __( 'Edit subfields', 'syntaxionblocks' ),
						onClick: stop( props.onEnter ),
					}, icon( 'arrow-right-alt2' ) )
					: null,
				el( 'button', {
					type: 'button', className: 'sb-btn sb-btn--icon',
					title: __( 'Duplicate', 'syntaxionblocks' ),
					'aria-label': __( 'Duplicate this field', 'syntaxionblocks' ),
					onClick: stop( props.onDuplicate ),
				}, icon( 'admin-page' ) ),
				el( 'button', {
					type: 'button', className: 'sb-btn sb-btn--icon is-destructive',
					title: __( 'Remove', 'syntaxionblocks' ),
					'aria-label': __( 'Remove this field', 'syntaxionblocks' ),
					onClick: stop( props.onRemove ),
				}, icon( 'trash' ) )
			)
		);
	}

	/* ---- the canvas list ------------------------------------------------ */

	/*
	 * Dragging a row does one of three things, decided on every pointer move:
	 *
	 *   reorder  the rows it passes slide aside, as before;
	 *   into     over the middle of a repeater or flexible row, it drops inside
	 *            that container (a flexible row offers one target per layout);
	 *   out      over a breadcrumb, it moves up to that level.
	 *
	 * Rows are measured once, when the drag starts, and hit-tested against
	 * those measurements (offset by any scrolling since), so the rows sliding
	 * about can't change what is under the pointer. Breadcrumbs and layout
	 * targets are hit-tested live. Nothing re-renders until pointer up.
	 */
	var INTO_ZONE = 0.22; // the top and bottom 22% of a container row still reorder

	/** The drop overlay on a container row, shown only while it is the target. */
	function IntoOverlay( props ) {
		var f = props.field;
		var name = f.label || f.name || __( '(unnamed field)', 'syntaxionblocks' );
		if ( f.type === 'flexible' ) {
			var layouts = f.layouts || [];
			return el( 'div', { className: 'sb-into', 'aria-hidden': 'true' },
				el( 'span', { className: 'sb-into__lead' }, __( 'Into layout', 'syntaxionblocks' ) ),
				layouts.length
					? layouts.map( function ( l, j ) {
						return el( 'span', {
							key: l._key || j, className: 'sb-into__zone', 'data-sb-layout': j,
						}, l.label || l.name || __( '(unnamed layout)', 'syntaxionblocks' ) );
					} )
					: el( 'span', { className: 'sb-into__none' }, __( 'Add a layout first', 'syntaxionblocks' ) )
			);
		}
		return el( 'div', { className: 'sb-into', 'aria-hidden': 'true' },
			el( 'span', { className: 'sb-into__zone is-only' },
				/* translators: %s: the repeater's label. */
				sprintf( __( 'Move into %s', 'syntaxionblocks' ), name ) )
		);
	}

	function FieldCanvas( props ) {
		var fields = props.value || [];

		var listRef = useRef( null );
		var dragRef = useRef( null );
		// Handlers close over the render the drag started in; read these instead.
		var propsRef = useRef( props );
		propsRef.current = props;

		function scrollOffset( d ) {
			return listRef.current ? listRef.current.getBoundingClientRect().top - d.listTop : 0;
		}

		function setShifts( d, to ) {
			d.items.forEach( function ( row, k ) {
				if ( k === d.from ) return;
				var t = 0;
				if ( d.from < to && k > d.from && k <= to ) t = -d.shift;
				else if ( to < d.from && k >= to && k < d.from ) t = d.shift;
				row.style.transform = t ? 'translateY(' + t + 'px)' : '';
			} );
		}

		function clearTarget( d ) {
			if ( d.intoEl ) d.intoEl.classList.remove( 'sb-is-dropinto' );
			if ( d.zoneEl ) d.zoneEl.classList.remove( 'is-hot' );
			if ( d.crumbEl ) d.crumbEl.classList.remove( 'sb-is-dropout' );
			d.intoEl = d.zoneEl = d.crumbEl = null;
			if ( listRef.current ) listRef.current.classList.remove( 'sb-is-targeting' );
		}

		function onDown( i, e ) {
			if ( e.button !== undefined && e.button !== 0 ) return;
			if ( ! listRef.current ) return;
			var items = Array.prototype.slice.call(
				listRef.current.querySelectorAll( ':scope > .sb-rowwrap' )
			);
			if ( ! items[ i ] ) return;
			e.preventDefault();
			e.stopPropagation();
			var rects = items.map( function ( r ) { return r.getBoundingClientRect(); } );
			var next = rects[ i + 1 ], prev = rects[ i - 1 ];
			var gap = next ? next.top - rects[ i ].bottom : prev ? rects[ i ].top - prev.bottom : 0;
			dragRef.current = {
				from: i, to: i, mode: 'reorder', target: null,
				startX: e.clientX, startY: e.clientY, items: items, rects: rects,
				listTop: listRef.current.getBoundingClientRect().top,
				shift: rects[ i ].height + gap,
			};
			listRef.current.classList.add( 'sb-is-sorting' );
			document.body.classList.add( 'sb-is-dragging-field' );
			items[ i ].classList.add( 'sb-is-lifted' );
			try { e.currentTarget.setPointerCapture( e.pointerId ); } catch ( _ ) {}
		}

		/** The first drop target under the pointer that isn't the dragged row. */
		function hitAt( d, x, y, selector ) {
			var stack = document.elementsFromPoint ? document.elementsFromPoint( x, y ) : [];
			for ( var n = 0; n < stack.length; n++ ) {
				if ( d.items[ d.from ].contains( stack[ n ] ) ) continue;
				var hit = stack[ n ].closest ? stack[ n ].closest( selector ) : null;
				if ( hit ) return hit;
			}
			return null;
		}

		function onMove( e ) {
			var d = dragRef.current;
			if ( ! d ) return;
			var p = propsRef.current;
			var off = scrollOffset( d );
			var rects = d.rects;
			var from = d.from;
			var dx = e.clientX - d.startX;
			var dy = e.clientY - d.startY;
			d.items[ from ].style.transform = 'translate(' + dx + 'px,' + ( dy - off ) + 'px)';
			// The dragged row moves with the list when it scrolls, so its
			// visual offset subtracts the scroll; positions compare in the
			// coordinates the rows were measured in.
			var y = e.clientY - off;

			clearTarget( d );

			// Out: a breadcrumb above the list.
			var crumb = hitAt( d, e.clientX, e.clientY, '[data-sb-crumb]' );
			if ( crumb ) {
				crumb.classList.add( 'sb-is-dropout' );
				d.crumbEl = crumb;
				listRef.current.classList.add( 'sb-is-targeting' );
				d.mode = 'out';
				d.target = { level: parseInt( crumb.getAttribute( 'data-sb-crumb' ), 10 ) };
				d.to = from;
				setShifts( d, from );
				return;
			}

			// Into: the middle band of a container row.
			for ( var k = 0; k < rects.length; k++ ) {
				if ( k === from ) continue;
				var r = rects[ k ];
				if ( y < r.top || y > r.bottom ) continue;
				var band = r.height * INTO_ZONE;
				if ( y < r.top + band || y > r.bottom - band ) break;
				if ( ! p.canDropInto || ! p.canDropInto( from, k ) ) break;
				var f = fields[ k ];
				var row = d.items[ k ];
				row.classList.add( 'sb-is-dropinto' );
				d.intoEl = row;
				var layout = null;
				if ( f.type === 'flexible' ) {
					var zone = hitAt( d, e.clientX, e.clientY, '[data-sb-layout]' );
					if ( zone && row.contains( zone ) ) {
						layout = parseInt( zone.getAttribute( 'data-sb-layout' ), 10 );
					} else if ( ( f.layouts || [] ).length === 1 ) {
						layout = 0;
						zone = row.querySelector( '[data-sb-layout]' );
					} else {
						zone = null;
					}
					if ( zone ) {
						zone.classList.add( 'is-hot' );
						d.zoneEl = zone;
					}
				}
				listRef.current.classList.add( 'sb-is-targeting' );
				d.mode = 'into';
				d.target = ( f.type === 'flexible' && layout == null ) ? null : { index: k, layout: layout };
				d.to = from;
				setShifts( d, from );
				return;
			}

			// Reorder, as before.
			var mid = rects[ from ].top + rects[ from ].height / 2 + ( y - d.startY );
			var to = 0;
			rects.forEach( function ( rr, kk ) {
				if ( kk !== from && rr.top + rr.height / 2 < mid ) to++;
			} );
			d.mode = 'reorder';
			d.target = null;
			d.to = to;
			setShifts( d, to );
		}

		function finish( commit ) {
			var d = dragRef.current;
			if ( ! d ) return;
			dragRef.current = null;
			clearTarget( d );
			if ( listRef.current ) listRef.current.classList.remove( 'sb-is-sorting' );
			document.body.classList.remove( 'sb-is-dragging-field' );
			d.items.forEach( function ( row ) {
				row.classList.remove( 'sb-is-lifted' );
				row.style.transform = '';
			} );
			if ( ! commit ) return;
			var p = propsRef.current;
			if ( d.mode === 'out' && d.target ) {
				p.onMoveOut( d.from, d.target.level );
				return;
			}
			if ( d.mode === 'into' ) {
				if ( d.target ) p.onMoveInto( d.from, d.target.index, d.target.layout );
				return;
			}
			if ( d.to === d.from ) return;
			var next = fields.slice();
			var item = next.splice( d.from, 1 )[ 0 ];
			next.splice( d.to, 0, item );
			p.onReorder( next, d.from, d.to );
		}
		function onUp() { finish( true ); }
		function onCancel() { finish( false ); }

		// Escape abandons a drag in progress.
		useEffect( function () {
			function onKey( e ) {
				if ( e.key === 'Escape' && dragRef.current ) finish( false );
			}
			document.addEventListener( 'keydown', onKey );
			return function () { document.removeEventListener( 'keydown', onKey ); };
		} );

		return el( 'div', { className: 'sb-rows', ref: listRef },
			fields.length === 0
				? el( 'div', { className: 'sb-listempty' }, __( 'No fields at this level yet.', 'syntaxionblocks' ) )
				: null,
			fields.map( function ( f, i ) {
				return el( 'div', { key: f._key, className: 'sb-rowwrap' },
					el( FieldRow, {
						value: f,
						selected: props.selected === i,
						onSelect: function () { props.onSelect( i ); },
						onEnter: f.type === 'repeater' && props.canNest
							? function () { props.onEnter( i ); }
							: null,
						onDuplicate: function () { props.onDuplicate( i ); },
						onRemove: function () { props.onRemove( i ); },
						onMove: function ( delta ) {
							var to = i + delta;
							if ( to < 0 || to >= fields.length ) return;
							props.onReorder( move( fields, i, delta ), i, to );
						},
						onDragDown: function ( e ) { onDown( i, e ); },
						onDragMove: onMove,
						onDragUp: onUp,
						onDragCancel: onCancel,
					} ),
					isContainer( f ) ? el( IntoOverlay, { field: f } ) : null
				);
			} ),
			el( 'button', {
				type: 'button',
				className: 'sb-btn sb-btn--dashed sb-addrow',
				onClick: props.onAdd,
			}, __( 'Add field', 'syntaxionblocks' ) )
		);
	}

	/* ---- inspector: a field's settings ---------------------------------- */

	function FieldSettings( props ) {
		var f = props.value;
		var canNest = props.canNest;

		function set( patch ) { props.onChange( Object.assign( {}, f, patch ) ); }

		// Typing the label auto-fills the key until the user diverges it by hand.
		function onLabel( v ) {
			var patch = { label: v };
			if ( f.name === '' || f.name === keyify( f.label ) ) {
				patch.name = keyify( v );
			}
			set( patch );
		}

		// At the nesting cap, stop offering container types: the server would
		// collapse one to a plain text field, and offering it would be a lie.
		// (The free edition's list has no container types to begin with.)
		var types = canNest
			? FIELD_TYPES
			: FIELD_TYPES.filter( function ( t ) {
				return t.value !== 'repeater' && t.value !== 'flexible';
			} );

		var out = [
			el( c.TextControl, {
				key: 'label',
				label: __( 'Label', 'syntaxionblocks' ),
				value: f.label,
				onChange: onLabel,
			} ),
			el( 'div', { key: 'name', className: 'sb-mono-input' },
				el( c.TextControl, {
					label: __( 'Name (key)', 'syntaxionblocks' ),
					help: __( 'Auto-filled from the label · this is what templates read.', 'syntaxionblocks' ),
					value: f.name,
					onChange: function ( v ) { set( { name: keyify( v ) } ); },
				} )
			),
			el( c.SelectControl, {
				key: 'type',
				label: __( 'Type', 'syntaxionblocks' ),
				value: f.type,
				options: types,
				onChange: function ( v ) { set( { type: v } ); },
			} ),
		];

		if ( IS_FREE ) {
			out.push( el( 'p', { key: 'pro-note', className: 'sb-pro-note' },
				__( 'Repeater, flexible content and gallery fields, and options pages, are in SyntaxionBlocks Pro, a separate plugin.', 'syntaxionblocks' ) + ' ',
				el( 'a', { href: PRO_URL, target: '_blank', rel: 'noopener noreferrer' },
					__( 'Learn more', 'syntaxionblocks' ) )
			) );
		}

		if ( f.type === 'select' || f.type === 'radio' ) {
			out.push( el( OptionsEditor, {
				key: 'opts', value: f.options,
				onChange: function ( opts ) { set( { options: opts } ); },
			} ) );
			out.push( el( c.TextControl, {
				key: 'def', label: __( 'Default value', 'syntaxionblocks' ),
				value: f.default, onChange: function ( v ) { set( { default: v } ); },
			} ) );
		} else if ( f.type === 'checkbox' ) {
			out.push( el( OptionsEditor, {
				key: 'opts', value: f.options,
				onChange: function ( opts ) { set( { options: opts } ); },
			} ) );
		} else if ( f.type === 'toggle' ) {
			out.push( el( 'div', { key: 'def', className: 'sb-panel' },
				el( c.ToggleControl, {
					label: __( 'Default: on', 'syntaxionblocks' ),
					checked: !! f.default,
					onChange: function ( v ) { set( { default: v } ); },
				} )
			) );
		} else if ( f.type === 'number' ) {
			out.push( el( c.TextControl, {
				key: 'def', type: 'number', label: __( 'Default value', 'syntaxionblocks' ),
				value: f.default, onChange: function ( v ) { set( { default: v } ); },
			} ) );
		} else if ( f.type === 'range' ) {
			out.push( el( 'div', { key: 'range', className: 'sb-panel' },
				el( 'div', { className: 'sb-panel__head' },
					el( 'span', { className: 'sb-eyebrow' }, __( 'Range', 'syntaxionblocks' ) ) ),
				el( 'div', { className: 'sb-grid2' },
					el( c.TextControl, {
						type: 'number', label: __( 'Min', 'syntaxionblocks' ), value: f.min,
						onChange: function ( v ) { set( { min: v } ); },
					} ),
					el( c.TextControl, {
						type: 'number', label: __( 'Max', 'syntaxionblocks' ), value: f.max,
						onChange: function ( v ) { set( { max: v } ); },
					} ),
					el( c.TextControl, {
						type: 'number', label: __( 'Step', 'syntaxionblocks' ), value: f.step,
						onChange: function ( v ) { set( { step: v } ); },
					} ),
					el( c.TextControl, {
						type: 'number', label: __( 'Default', 'syntaxionblocks' ), value: f.default,
						onChange: function ( v ) { set( { default: v } ); },
					} )
				)
			) );
		} else if ( f.type === 'post' || f.type === 'taxonomy' || f.type === 'user' ) {
			if ( f.type === 'post' ) {
				out.push( el( 'div', { key: 'pt', className: 'sb-panel' },
					el( 'div', { className: 'sb-panel__head' },
						el( 'span', { className: 'sb-eyebrow' }, __( 'Post types', 'syntaxionblocks' ) ) ),
					el( 'div', { className: 'sb-checkrow' },
						POST_TYPES.map( function ( pt ) {
							var on = ( f.postTypes || [] ).indexOf( pt.value ) !== -1;
							return el( c.CheckboxControl, {
								key: pt.value,
								label: pt.label,
								checked: on,
								onChange: function () {
									var next = on
										? f.postTypes.filter( function ( v ) { return v !== pt.value; } )
										: ( f.postTypes || [] ).concat( [ pt.value ] );
									set( { postTypes: next.length ? next : [ 'post' ] } );
								},
							} );
						} )
					)
				) );
			}
			if ( f.type === 'taxonomy' ) {
				out.push( el( c.SelectControl, {
					key: 'tax',
					label: __( 'Taxonomy', 'syntaxionblocks' ),
					value: f.taxonomy,
					options: TAXONOMIES,
					onChange: function ( v ) { set( { taxonomy: v } ); },
				} ) );
			}
			out.push( el( 'div', { key: 'multi', className: 'sb-panel' },
				el( c.ToggleControl, {
					label: __( 'Allow selecting more than one', 'syntaxionblocks' ),
					help: __( 'Off stores a single ID; on stores an ordered list.', 'syntaxionblocks' ),
					checked: !! f.multiple,
					onChange: function ( v ) { set( { multiple: v } ); },
				} )
			) );
		} else if ( TEXTISH.indexOf( f.type ) !== -1 ) {
			out.push( el( c.TextControl, {
				key: 'def',
				type: f.type === 'date' ? 'date' : ( f.type === 'color' ? 'text' : 'text' ),
				label: __( 'Default value', 'syntaxionblocks' ),
				placeholder: __( 'Leave blank for none', 'syntaxionblocks' ),
				value: f.default,
				onChange: function ( v ) { set( { default: v } ); },
			} ) );
		}

		return el( 'div', null, out );
	}

	/* ---- inspector: the block's or page's own settings ------------------- */

	function BlockSettings( props ) {
		var b = props.value;
		function set( patch ) { props.onChange( Object.assign( {}, b, patch ) ); }
		function setSupports( patch ) { set( { supports: Object.assign( {}, b.supports, patch ) } ); }

		function onTitle( v ) {
			var patch = { title: v };
			if ( ! b._id && ( b.slug === '' || b.slug === slugify( b.title ) ) ) {
				patch.slug = slugify( v );
			}
			set( patch );
		}

		return el( 'div', null,
			el( c.TextControl, {
				label: __( 'Title', 'syntaxionblocks' ), value: b.title, onChange: onTitle,
			} ),
			el( 'div', { className: 'sb-mono-input' },
				el( c.TextControl, {
					label: __( 'Slug', 'syntaxionblocks' ),
					help: __( 'The block name — change with care once it is published.', 'syntaxionblocks' ),
					value: b.slug,
					onChange: function ( v ) { set( { slug: slugify( v ) } ); },
				} )
			),
			el( c.TextareaControl, {
				label: __( 'Description', 'syntaxionblocks' ),
				rows: 3,
				value: b.description,
				onChange: function ( v ) { set( { description: v } ); },
			} ),
			el( c.SelectControl, {
				label: __( 'Category', 'syntaxionblocks' ), value: b.category, options: CATEGORIES,
				onChange: function ( v ) { set( { category: v } ); },
			} ),
			el( 'div', { className: 'sb-panel' },
				el( 'div', { className: 'sb-panel__head' },
					el( 'span', { className: 'sb-eyebrow' }, __( 'Supports', 'syntaxionblocks' ) ) ),
				el( c.ToggleControl, {
					label: __( 'Alignments', 'syntaxionblocks' ),
					checked: !! b.supports.align,
					onChange: function ( v ) { setSupports( { align: v } ); },
				} ),
				el( c.ToggleControl, {
					label: __( 'Anchor', 'syntaxionblocks' ),
					checked: !! b.supports.anchor,
					onChange: function ( v ) { setSupports( { anchor: v } ); },
				} )
			)
		);
	}

	/* ---- app shell ------------------------------------------------------ */

	function App() {
		var s1 = useState( [] ); var blocks = s1[ 0 ]; var setBlocks = s1[ 1 ];
		var s2 = useState( null ); var current = s2[ 0 ]; var setCurrent = s2[ 1 ];
		var s3 = useState( true ); var loading = s3[ 0 ]; var setLoading = s3[ 1 ];
		var s4 = useState( false ); var saving = s4[ 0 ]; var setSaving = s4[ 1 ];
		var s5 = useState( null ); var notice = s5[ 0 ]; var setNotice = s5[ 1 ];
		var s6 = useState( null ); var exportText = s6[ 0 ]; var setExportText = s6[ 1 ];
		var s7 = useState( false ); var copied = s7[ 0 ]; var setCopied = s7[ 1 ];
		var s8 = useState( null ); var importResult = s8[ 0 ]; var setImportResult = s8[ 1 ];
		var s9 = useState( false ); var importing = s9[ 0 ]; var setImporting = s9[ 1 ];
		// A parsed file awaiting confirmation, with its dry-run preview.
		var s10 = useState( null ); var pendingImport = s10[ 0 ]; var setPendingImport = s10[ 1 ];
		// Blocks and options pages are two lists of the same kind of thing, so
		// they share this screen rather than adding a second admin menu entry.
		var s11 = useState( 'blocks' ); var tab = s11[ 0 ]; var setTab = s11[ 1 ];
		var s12 = useState( [] ); var pages = s12[ 0 ]; var setPages = s12[ 1 ];
		var s13 = useState( null ); var currentPage = s13[ 0 ]; var setCurrentPage = s13[ 1 ];
		// Where the canvas is pointed, and what the inspector is showing.
		var s14 = useState( [] ); var path = s14[ 0 ]; var setPath = s14[ 1 ];
		var s15 = useState( null ); var sel = s15[ 0 ]; var setSel = s15[ 1 ];
		var s16 = useState( 'settings' ); var insTab = s16[ 0 ]; var setInsTab = s16[ 1 ];
		var s17 = useState( '' ); var search = s17[ 0 ]; var setSearch = s17[ 1 ];
		var s18 = useState( false ); var dirty = s18[ 0 ]; var setDirty = s18[ 1 ];
		// Inside a container, "nothing selected" shows that level rather than the
		// document's settings; this is the header's Settings button asking for
		// them anyway. Any move to another level clears it.
		var s19 = useState( false ); var docOpen = s19[ 0 ]; var setDocOpen = s19[ 1 ];
		var s20 = useState( loadPaneWidths ); var paneW = s20[ 0 ]; var setPaneW = s20[ 1 ];
		var bodyRef = useRef( null );
		// Read inside drag handlers, which close over the render they started in.
		var paneRef = useRef( paneW );
		paneRef.current = paneW;

		/** Resize one pane, never squeezing the canvas below CANVAS_MIN. */
		function resizePane( which, w ) {
			var other = which === 'rail' ? 'insp' : 'rail';
			var total = bodyRef.current ? bodyRef.current.clientWidth : Infinity;
			var room = total - paneRef.current[ other ] - CANVAS_MIN;
			var next = clampPane( which, Math.min( w, room ) );
			if ( next === paneRef.current[ which ] ) return;
			var widths = Object.assign( {}, paneRef.current );
			widths[ which ] = next;
			paneRef.current = widths;
			setPaneW( widths );
		}
		function persistPanes() { savePaneWidths( paneRef.current ); }
		var fileRef = useRef( null );

		var isOptions = tab === 'options';
		var doc = isOptions ? currentPage : current;

		function refresh() {
			return apiFetch( { url: data.restUrl } ).then( function ( list ) {
				setBlocks( list );
				setLoading( false );
				return list;
			} );
		}

		function refreshPages() {
			return Promise.resolve( [] );
		}

		useEffect( function () {
			refresh();
			refreshPages();
		}, [] );

		function flash( status, message ) {
			setNotice( { status: status, message: message } );
		}

		/** Point the canvas at a document's own fields, with nothing selected. */
		function resetView() {
			setPath( [] );
			setSel( null );
			setInsTab( 'settings' );
			setDirty( false );
		}

		function setDoc( next ) {
			if ( isOptions ) {
				setCurrentPage( next );
			} else {
				setCurrent( next );
			}
			setDirty( true );
		}
		function patchDoc( patch ) {
			setDoc( Object.assign( {}, doc, patch ) );
		}

		/* ---- the level the canvas is showing ----------------------------- */

		var levelFields = doc ? fieldsAtPath( doc.fields, path ) : [];
		var depth = path.length;
		var canNest = depth < MAX_NESTING;
		var selField = sel != null ? levelFields[ sel ] : null;

		useEffect( function () { setDocOpen( false ); }, [ path ] );

		function setLevelFields( next ) {
			patchDoc( { fields: replaceAtPath( doc.fields, path, next ) } );
		}
		/**
		 * Selecting a field always lands on its settings. Carrying the Logic tab
		 * across a selection means clicking a repeater and being shown rules
		 * instead of its subfields, which reads as the click not having worked.
		 */
		function selectField( i ) {
			setSel( i );
			setInsTab( 'settings' );
		}
		function updateField( i, val ) {
			var next = levelFields.slice();
			next[ i ] = val;
			setLevelFields( next );
		}
		function addField() {
			setLevelFields( levelFields.concat( [ newField() ] ) );
			selectField( levelFields.length );
		}
		function removeField( i ) {
			setLevelFields( levelFields.filter( function ( _, idx ) { return idx !== i; } ) );
			if ( sel === i ) {
				setSel( null );
			} else if ( sel != null && sel > i ) {
				setSel( sel - 1 );
			}
		}
		function duplicate( i ) {
			var copy = duplicateField( levelFields[ i ], levelFields );
			var next = levelFields.slice();
			next.splice( i + 1, 0, copy );
			setLevelFields( next );
			selectField( i + 1 );
		}
		function reorder( next, from, to ) {
			setLevelFields( next );
			// Keep the same field selected after it has moved.
			if ( sel === from ) {
				setSel( to );
			} else if ( sel != null ) {
				var s = sel;
				if ( from < s && to >= s ) s -= 1;
				else if ( from > s && to <= s ) s += 1;
				setSel( s );
			}
		}

		/**
		 * Move field `i` of this level to the list at `dest` — inside a
		 * container, or up to an ancestor's level. The canvas stays where it
		 * is, so moving several fields in turn is several drags, not several
		 * trips back. The notice says where it went.
		 */
		function moveFieldTo( i, dest ) {
			var f = levelFields[ i ];
			var res = moveAcross( doc.fields, path, i, dest );
			if ( ! f || ! res ) return;
			patchDoc( { fields: res.fields } );
			if ( sel === i ) setSel( null );
			else if ( sel != null && sel > i ) setSel( sel - 1 );

			var name = f.label || f.name || __( '(unnamed field)', 'syntaxionblocks' );
			var where = levelName( dest );
			/* translators: 1: the field's label. 2: where it was moved to. */
			var msg = sprintf( __( 'Moved "%1$s" to %2$s.', 'syntaxionblocks' ), name, where );
			if ( res.renamed ) {
				/* translators: %s: the field's new key. */
				msg += ' ' + sprintf( __( 'A field there already used its key, so it is now "%s".', 'syntaxionblocks' ), res.field.name );
			}
			if ( f.conditions && f.conditions.length ) {
				msg += ' ' + __( 'Its conditions compare against the fields where it was — check its Logic tab.', 'syntaxionblocks' );
			}
			flash( 'success', msg );
		}

		/** "the top level" / "Slides" / "Sections · Hero" — for notices. */
		function levelName( dest ) {
			if ( ! dest.length ) return __( 'the top level', 'syntaxionblocks' );
			var trail = crumbTrail( doc.fields, dest );
			var last = trail[ trail.length - 1 ];
			if ( ! last ) return '';
			return '"' + ( last.sub ? last.label + ' · ' + last.sub : last.label ) + '"';
		}

		function canDropInto( from, k ) {
			var target = levelFields[ k ];
			if ( k === from || ! isContainer( target ) ) return false;
			if ( target.type === 'flexible' && ! ( target.layouts || [] ).length ) return false;
			return fitsAtDepth( levelFields[ from ], depth + 1 );
		}

		/** Enter a repeater's subfields, or one layout of a flexible field. */
		function enterField( i, layoutIndex ) {
			var step = { field: i };
			if ( layoutIndex != null ) step.layout = layoutIndex;
			var children = childrenOf( levelFields[ i ], layoutIndex );
			setPath( path.concat( [ step ] ) );
			setSel( children.length ? 0 : null );
			setInsTab( 'settings' );
		}

		/** Add a field inside the selected container and go straight to it. */
		function addChildField( i, layoutIndex ) {
			var f = levelFields[ i ];
			var children = childrenOf( f, layoutIndex ).concat( [ newField() ] );
			var next;
			if ( layoutIndex != null ) {
				var layouts = ( f.layouts || [] ).slice();
				layouts[ layoutIndex ] = Object.assign( {}, layouts[ layoutIndex ], { subfields: children } );
				next = Object.assign( {}, f, { layouts: layouts } );
			} else {
				next = Object.assign( {}, f, { subfields: children } );
			}
			updateField( i, next );

			var step = { field: i };
			if ( layoutIndex != null ) step.layout = layoutIndex;
			setPath( path.concat( [ step ] ) );
			setSel( children.length - 1 );
			setInsTab( 'settings' );
		}

		/**
		 * Jump to a level in the trail. `i` is an index into the breadcrumb, so
		 * level `i` is the contents of crumb `i`; -1 is the document's own fields.
		 */
		function goToLevel( i ) {
			var nextPath = i < 0 ? [] : path.slice( 0, i + 1 );
			var arriving = fieldsAtPath( doc.fields, nextPath );
			setPath( nextPath );
			// Land on something, the same way entering a container does, rather
			// than on an inspector showing the document you did not click.
			setSel( arriving.length ? 0 : null );
			setInsTab( 'settings' );
		}

		/**
		 * Edit the container whose contents are on screen. Its settings live one
		 * level up, where it is a row — so step out and select it there, rather
		 * than making the breadcrumb mean two different things.
		 */
		function editContainer() {
			if ( ! path.length ) return;
			var last = path[ path.length - 1 ];
			setPath( path.slice( 0, -1 ) );
			selectField( last.field );
		}

		/* ---- documents ---------------------------------------------------- */

		function openBlock( id ) {
			apiFetch( { url: data.restUrl + '/' + id } ).then( function ( b ) {
				setCurrent( hydrateBlock( b ) );
				resetView();
			} ).catch( function ( err ) {
				flash( 'error', ( err && err.message ) || __( 'That block could not be opened.', 'syntaxionblocks' ) );
			} );
		}

		function startNew() {
			setCurrent( blankBlock() );
			resetView();
		}

		/**
		 * Refuse a save that would lose fields, and take the user to the one
		 * that needs fixing. True when the document is safe to send.
		 */
		function checkSaveable( d ) {
			var problem = findUnsaveable( d.fields );
			if ( ! problem ) return true;
			setPath( problem.path );
			setSel( problem.sel );
			setInsTab( 'settings' );
			flash( 'error', problem.message );
			return false;
		}

		/**
		 * The document to save, with a slug. The slug lives in the document's
		 * settings, behind the header's Settings button, so it is easy never to
		 * see it: a document with a title gets its slug made from that, as the
		 * title field already does as you type. With neither, open the settings
		 * on the title and say so, rather than naming a field the user cannot
		 * see. Null when there is nothing to save yet.
		 */
		function withSlug( d ) {
			if ( slugify( d.slug || '' ) ) return d;
			var fromTitle = slugify( d.title || '' );
			if ( fromTitle ) {
				var named = Object.assign( {}, d, { slug: fromTitle } );
				if ( isOptions ) setCurrentPage( named ); else setCurrent( named );
				return named;
			}
			setPath( [] );
			setSel( null );
			setDocOpen( true );
			setInsTab( 'settings' );
			flash( 'error', isOptions
				? __( 'Give the options page a title (or a slug) in its settings before creating it.', 'syntaxionblocks' )
				: __( 'Give the block a title (or a slug) in its settings before creating it.', 'syntaxionblocks' ) );
			// After the inspector has re-rendered with the settings in it.
			setTimeout( function () {
				var input = document.querySelector( '.sb-insp__body input' );
				if ( input ) input.focus();
			}, 0 );
			return null;
		}

		function save() {
			if ( ! checkSaveable( current ) ) return;
			var block = withSlug( current );
			if ( ! block ) return;

			var payload = serializeBlock( block );

			setSaving( true );
			var isNew = ! current._id;
			var req = isNew
				? { url: data.restUrl, method: 'POST', data: payload }
				: { url: data.restUrl + '/' + current._id, method: 'POST', data: payload };

			apiFetch( req ).then( function ( saved ) {
				setSaving( false );
				flash( 'success', isNew
					? __( 'Block created. Reload the editor to use it.', 'syntaxionblocks' )
					: __( 'Block saved.', 'syntaxionblocks' ) );
				setCurrent( hydrateBlock( saved ) );
				setDirty( false );
				setPath( [] );
				setSel( null );
				refresh();
			} ).catch( function ( err ) {
				setSaving( false );
				flash( 'error', ( err && err.message ) || __( 'Save failed.', 'syntaxionblocks' ) );
			} );
		}

		function remove() {
			if ( ! current._id ) { setCurrent( null ); resetView(); return; }
			// eslint-disable-next-line no-alert
			if ( ! window.confirm( __( 'Delete this block?', 'syntaxionblocks' ) ) ) return;
			apiFetch( { url: data.restUrl + '/' + current._id, method: 'DELETE' } ).then( function () {
				flash( 'success', __( 'Block deleted.', 'syntaxionblocks' ) );
				setCurrent( null );
				resetView();
				refresh();
			} ).catch( function ( err ) {
				flash( 'error', ( err && err.message ) || __( 'Delete failed.', 'syntaxionblocks' ) );
			} );
		}

		function duplicateDoc() {
			if ( isOptions || ! current || ! current._id ) return;
			apiFetch( { url: data.restUrl + '/' + current._id + '/duplicate', method: 'POST' } ).then( function ( b ) {
				flash( 'success', __( 'Block duplicated.', 'syntaxionblocks' ) );
				setCurrent( hydrateBlock( b ) );
				resetView();
				refresh();
			} ).catch( function ( err ) {
				flash( 'error', ( err && err.message ) || __( 'Duplicate failed.', 'syntaxionblocks' ) );
			} );
		}

		function exportPhp() {
			if ( ! doc || ! doc._id ) return;
			var url = data.restUrl + '/' + doc._id + '/export';
			apiFetch( { url: url } ).then( function ( res ) {
				setCopied( false );
				setExportText( res.php );
			} ).catch( function ( err ) {
				flash( 'error', ( err && err.message ) || __( 'Export failed.', 'syntaxionblocks' ) );
			} );
		}

		function copyExport() {
			if ( navigator.clipboard && navigator.clipboard.writeText ) {
				navigator.clipboard.writeText( exportText ).then( function () { setCopied( true ); } );
				return;
			}
			var ta = document.getElementById( 'sb-export-text' );
			if ( ta ) { ta.select(); document.execCommand( 'copy' ); setCopied( true ); }
		}

		/* ---- import / export (whole field setup) ------------------------- */

		/**
		 * Download the whole admin-managed field setup — blocks and options pages
		 * — as one JSON file to carry to another site.
		 */
		function exportAll() {
			apiFetch( { url: data.exportUrl + '?source=db' } ).then( function ( res ) {
				if ( ! res.count && ! res.optionsCount ) {
					flash( 'warning', __( 'There is nothing admin-built to export yet.', 'syntaxionblocks' ) );
					return;
				}
				var blob = new window.Blob( [ res.json ], { type: 'application/json' } );
				var url = window.URL.createObjectURL( blob );
				var a = document.createElement( 'a' );
				a.href = url;
				a.download = 'syntaxionblocks-blocks.json';
				document.body.appendChild( a );
				a.click();
				document.body.removeChild( a );
				window.URL.revokeObjectURL( url );
			} ).catch( function ( err ) {
				flash( 'error', ( err && err.message ) || __( 'Export failed.', 'syntaxionblocks' ) );
			} );
		}

		/**
		 * Read a chosen .json file and preview what importing it would do (a
		 * server-side dry run). Nothing is written yet — the result opens the
		 * confirmation modal, and confirmImport() commits it.
		 */
		function previewImportFile( e ) {
			var input = e.target;
			var file = input.files && input.files[ 0 ];
			input.value = ''; // let the same file be re-picked later
			if ( ! file ) return;

			var reader = new window.FileReader();
			reader.onload = function () {
				var parsed;
				try {
					parsed = JSON.parse( reader.result );
				} catch ( err ) {
					flash( 'error', __( 'That file is not valid JSON.', 'syntaxionblocks' ) );
					return;
				}
				setImporting( true );
				apiFetch( { url: data.importUrl + '?dry_run=1', method: 'POST', data: parsed } ).then( function ( res ) {
					setImporting( false );
					setPendingImport( { data: parsed, name: file.name, preview: res } );
				} ).catch( function ( err ) {
					setImporting( false );
					flash( 'error', ( err && err.message ) || __( 'That file could not be read as block definitions.', 'syntaxionblocks' ) );
				} );
			};
			reader.readAsText( file );
		}

		/** Commit the reviewed import (upsert: update by slug, add new). */
		function confirmImport() {
			if ( ! pendingImport ) return;
			setImporting( true );
			apiFetch( { url: data.importUrl, method: 'POST', data: pendingImport.data } ).then( function ( res ) {
				setImporting( false );
				setPendingImport( null );
				setImportResult( res );
				refresh();
				refreshPages();
			} ).catch( function ( err ) {
				setImporting( false );
				flash( 'error', ( err && err.message ) || __( 'Import failed.', 'syntaxionblocks' ) );
			} );
		}

		/* ---- rail --------------------------------------------------------- */

		var listSource = isOptions ? pages : blocks;
		var needle = search.trim().toLowerCase();
		var listItems = listSource.filter( function ( it ) {
			if ( ! needle ) return true;
			return ( ( it.title || '' ) + ' ' + ( it.slug || '' ) ).toLowerCase().indexOf( needle ) !== -1;
		} );
		var conflicts = listSource.filter( function ( it ) { return it._conflict; } ).length;

		function railRow( it ) {
			var isActive = doc && doc._id && doc._id === it._id;
			var count = ( it.fields || [] ).length;
			return el( 'li', { key: it._id },
				el( 'button', {
					type: 'button',
					className: 'sb-item' + ( isActive ? ' is-active' : '' ),
					'aria-current': isActive ? 'true' : null,
					onClick: function () {
						openBlock( it._id );
					},
				},
					el( 'span', { className: 'sb-item__chip' },
						icon( isOptions ? 'admin-settings' : ( it.icon || 'block-default' ) ) ),
					el( 'span', { className: 'sb-item__text' },
						el( 'span', { className: 'sb-item__title' }, it.title || it.slug ),
						el( 'span', { className: 'sb-item__meta' },
							isOptions ? it.slug : ( 'syntaxionblocks/' + it.slug ) )
					),
					el( 'span', { className: 'sb-count' }, String( count ) ),
					it._conflict
						? el( 'span', {
							className: 'sb-item__flag',
							title: isOptions
								? __( 'A code-registered options page uses this slug', 'syntaxionblocks' )
								: __( 'A code-registered block uses this name', 'syntaxionblocks' ),
						}, '!' )
						: null
				)
			);
		}

		var rail = el( 'aside', { className: 'sb-rail' },
			el( PaneResizer, {
				which: 'rail', edge: 'right', width: paneW.rail,
				label: __( 'Resize the block list', 'syntaxionblocks' ),
				onChange: function ( w ) { resizePane( 'rail', w ); },
				onDone: persistPanes,
			} ),
			el( 'div', { className: 'sb-rail__search' },
				icon( 'search' ),
				el( 'input', {
					type: 'search',
					value: search,
					'aria-label': isOptions
						? __( 'Search options pages', 'syntaxionblocks' )
						: __( 'Search blocks', 'syntaxionblocks' ),
					placeholder: isOptions
						? __( 'Search options pages', 'syntaxionblocks' )
						: __( 'Search blocks', 'syntaxionblocks' ),
					onChange: function ( e ) { setSearch( e.target.value ); },
				} )
			),
			el( 'div', { className: 'sb-rail__head' },
				el( 'span', { className: 'sb-eyebrow' },
					isOptions ? __( 'Options pages', 'syntaxionblocks' ) : __( 'Blocks', 'syntaxionblocks' ) ),
				el( 'span', { className: 'sb-count' }, String( listItems.length ) )
			),
			loading
				? el( 'div', { className: 'sb-loading' }, el( c.Spinner ) )
				: el( 'ul', { className: 'sb-rail__list' },
					listItems.length === 0
						? el( 'li', { className: 'sb-listempty' },
							needle
								? __( 'Nothing matches that search.', 'syntaxionblocks' )
								: ( isOptions
									? __( 'No options pages yet.', 'syntaxionblocks' )
									: __( 'No blocks yet.', 'syntaxionblocks' ) ) )
						: null,
					listItems.map( railRow )
				),
			conflicts
				? el( 'div', { className: 'sb-rail__foot' },
					icon( 'editor-code' ),
					el( 'span', null, isOptions
						/* translators: %d: number of options pages overridden by code. */
						? sprintf( _n( '%d page is overridden by code', '%d pages are overridden by code', conflicts, 'syntaxionblocks' ), conflicts )
						/* translators: %d: number of blocks overridden by code. */
						: sprintf( _n( '%d block is overridden by code', '%d blocks are overridden by code', conflicts, 'syntaxionblocks' ), conflicts ) )
				)
				: null
		);

		/* ---- canvas ------------------------------------------------------- */

		var crumbs = doc ? crumbTrail( doc.fields, path ) : [];

		function docHeader() {
			var isNew = ! doc._id;
			var title = doc.title || ( isOptions
				? ( isNew ? __( 'New options page', 'syntaxionblocks' ) : __( 'Untitled options page', 'syntaxionblocks' ) )
				: ( isNew ? __( 'New block', 'syntaxionblocks' ) : __( 'Untitled block', 'syntaxionblocks' ) ) );
			var slug = isOptions
				? "syntaxionblocks_option( '" + ( doc.slug || '…' ) + "', … )"
				: 'syntaxionblocks/' + ( doc.slug || '…' );

			return el( 'div', { className: 'sb-doc' },
				el( 'span', { className: 'sb-doc__icon' },
					icon( isOptions ? 'admin-settings' : deriveIcon( doc.fields ) ) ),
				el( 'div', { className: 'sb-doc__text' },
					el( 'div', { className: 'sb-doc__line' },
						el( 'h1', { className: 'sb-doc__title' }, title ),
						el( 'code', { className: 'sb-doc__slug' }, slug )
					),
					doc.description
						? el( 'p', { className: 'sb-doc__desc' }, doc.description )
						: null
				),
				el( 'button', {
					type: 'button',
					className: 'sb-btn sb-btn--sm sb-doc__edit' + ( sel == null && ( ! depth || docOpen ) ? ' is-active' : '' ),
					onClick: function () { setSel( null ); setDocOpen( true ); setInsTab( 'settings' ); },
				}, icon( 'admin-generic' ), __( 'Settings', 'syntaxionblocks' ) )
			);
		}

		function breadcrumb() {
			if ( ! crumbs.length ) return null;
			var here = crumbs[ crumbs.length - 1 ];
			var parts = [
				el( 'button', {
					key: 'root', type: 'button', className: 'sb-crumbs__btn',
					'data-sb-crumb': -1,
					onClick: function () { goToLevel( -1 ); },
				}, doc.title || __( 'Fields', 'syntaxionblocks' ) ),
			];
			crumbs.forEach( function ( cr, i ) {
				var last = i === crumbs.length - 1;
				var text = cr.sub ? cr.label + ' · ' + cr.sub : cr.label;
				parts.push( el( 'span', { key: 's' + i, className: 'sb-crumbs__sep', 'aria-hidden': 'true' }, '›' ) );
				parts.push( last
					? el( 'span', { key: 'c' + i, className: 'sb-crumbs__here' }, text )
					: el( 'button', {
						key: 'c' + i, type: 'button', className: 'sb-crumbs__btn',
						'data-sb-crumb': i,
						onClick: function () { goToLevel( i ); },
					}, text )
				);
			} );

			return el( 'div', { className: 'sb-crumbs' },
				el( 'nav', {
					className: 'sb-crumbs__trail',
					'aria-label': __( 'Field path', 'syntaxionblocks' ),
				}, parts ),
				el( 'button', {
					type: 'button', className: 'sb-btn sb-btn--icon sb-crumbs__settings',
					onClick: editContainer,
					/* translators: %s: the name of the repeater or flexible field being edited. */
					title: sprintf( __( 'Settings for %s', 'syntaxionblocks' ), here.label ),
					/* translators: %s: the name of the repeater or flexible field being edited. */
					'aria-label': sprintf( __( 'Settings for %s', 'syntaxionblocks' ), here.label ),
				}, icon( 'admin-generic' ) )
			);
		}

		function canvas() {
			if ( ! doc ) {
				return el( 'div', { className: 'sb-empty' },
					el( 'div', { className: 'sb-empty__card' },
						el( 'span', { className: 'sb-empty__icon' }, icon( 'screenoptions' ) ),
						el( 'h2', null, isOptions
							? __( 'No options page open', 'syntaxionblocks' )
							: __( 'No block open', 'syntaxionblocks' ) ),
						el( 'p', null, isOptions
							? __( 'An options page is a field group for the site rather than for a block — contact details, social links, a footer notice. Values are edited on the page’s own screen and read in a template with syntaxionblocks_option().', 'syntaxionblocks' )
							: __( 'A block is a named field group. Pick one from the list to edit it, build a new one, or import a JSON export from another site — blocks are matched by slug, so nothing else is removed.', 'syntaxionblocks' ) ),
						el( 'div', { className: 'sb-empty__actions' },
							el( 'button', {
								type: 'button', className: 'sb-btn sb-btn--primary sb-btn--lg',
								onClick: startNew,
							}, isOptions
								? __( 'New options page', 'syntaxionblocks' )
								: __( 'New block', 'syntaxionblocks' ) ),
							el( 'button', {
								type: 'button', className: 'sb-btn sb-btn--lg',
								disabled: importing,
								onClick: function () { if ( fileRef.current ) fileRef.current.click(); },
							}, __( 'Import JSON', 'syntaxionblocks' ) )
						)
					)
				);
			}

			var conditional = levelFields.filter( function ( f ) {
				return f.conditions && f.conditions.length;
			} ).length;

			return el( 'main', { className: 'sb-canvas' },
				el( 'div', { className: 'sb-canvas__scroll' },
					doc._conflict
						? el( c.Notice, { status: 'warning', isDismissible: false },
							isOptions
								? __( 'A code-registered options page uses this slug and takes precedence; this saved page is inactive.', 'syntaxionblocks' )
								: __( 'A code-registered block uses this name and takes precedence; this saved block is inactive.', 'syntaxionblocks' ) )
						: null,

					docHeader(),
					breadcrumb(),

					el( 'div', { className: 'sb-sectionhead' },
						el( 'span', { className: 'sb-eyebrow' }, __( 'Fields', 'syntaxionblocks' ) ),
						el( 'span', { className: 'sb-count' },
							conditional
								/* translators: 1: field count, e.g. "6 fields". 2: how many of them are conditional. */
								? sprintf( __( '%1$s · %2$d conditional', 'syntaxionblocks' ), fieldCountLabel( levelFields.length ), conditional )
								: fieldCountLabel( levelFields.length ) ),
						el( 'span', { className: 'sb-sectionhead__rule' } ),
						el( 'button', {
							type: 'button', className: 'sb-btn sb-btn--sm',
							onClick: addField,
						}, icon( 'plus-alt2' ), __( 'Add field', 'syntaxionblocks' ) )
					),

					el( FieldCanvas, {
						value: levelFields,
						selected: sel,
						canNest: canNest,
						onSelect: selectField,
						onEnter: function ( i ) { enterField( i, null ); },
						onDuplicate: duplicate,
						onRemove: removeField,
						onReorder: reorder,
						canDropInto: canDropInto,
						onMoveInto: function ( from, k, layout ) {
							var step = { field: k };
							if ( layout != null ) step.layout = layout;
							moveFieldTo( from, path.concat( [ step ] ) );
						},
						onMoveOut: function ( from, level ) {
							moveFieldTo( from, level < 0 ? [] : path.slice( 0, level + 1 ) );
						},
						onAdd: addField,
					} )
				),

				el( 'div', { className: 'sb-canvas__foot' },
					el( 'button', {
						type: 'button', className: 'sb-btn sb-btn--primary sb-btn--lg',
						disabled: saving,
						onClick: save,
					}, saving
						? __( 'Saving…', 'syntaxionblocks' )
						: ( doc._id
							? __( 'Save changes', 'syntaxionblocks' )
							: ( isOptions ? __( 'Create options page', 'syntaxionblocks' ) : __( 'Create block', 'syntaxionblocks' ) ) ) ),
					( ! isOptions && doc._id )
						? el( 'button', {
							type: 'button', className: 'sb-btn sb-btn--lg', onClick: duplicateDoc,
						}, __( 'Duplicate', 'syntaxionblocks' ) )
						: null,
					( isOptions && doc._id && doc._url )
						? el( 'a', { className: 'sb-btn sb-btn--lg', href: doc._url },
							icon( 'edit' ), __( 'Edit values', 'syntaxionblocks' ) )
						: null,
					doc._id
						? el( 'button', {
							type: 'button', className: 'sb-btn sb-btn--lg', onClick: exportPhp,
						}, icon( 'editor-code' ), __( 'Export PHP', 'syntaxionblocks' ) )
						: null,
					el( 'span', { className: 'sb-canvas__note' + ( dirty ? ' is-dirty' : '' ) },
						dirty ? __( 'Unsaved changes', 'syntaxionblocks' ) : '' ),
					doc._id
						? el( 'button', {
							type: 'button', className: 'sb-btn sb-btn--danger sb-btn--lg', onClick: remove,
						}, __( 'Delete', 'syntaxionblocks' ) )
						: el( 'button', {
							type: 'button', className: 'sb-btn sb-btn--ghost sb-btn--lg',
							onClick: function () {
								if ( isOptions ) setCurrentPage( null ); else setCurrent( null );
								resetView();
							},
						}, __( 'Cancel', 'syntaxionblocks' ) )
				)
			);
		}

		/* ---- inspector ---------------------------------------------------- */

		/**
		 * The keyboard way to do what dragging onto a container or a
		 * breadcrumb does — and the only way to reach a level that isn't on
		 * screen, such as a sibling repeater's insides.
		 */
		function moveControl( i ) {
			var rootLabel = doc.title || __( 'Top level', 'syntaxionblocks' );
			var targets = moveTargets( doc.fields, path, i, rootLabel );
			if ( ! targets.length ) return null;
			return el( 'div', { className: 'sb-moveto' },
				el( c.SelectControl, {
					label: __( 'Move to', 'syntaxionblocks' ),
					help: __( 'Moves this field, and anything inside it, to another level. Content already entered in posts is not carried across.', 'syntaxionblocks' ),
					value: '',
					options: [ { value: '', label: __( 'Choose a level…', 'syntaxionblocks' ) } ].concat(
						targets.map( function ( t, n ) { return { value: String( n ), label: t.label }; } )
					),
					onChange: function ( v ) {
						if ( v === '' ) return;
						var t = targets[ parseInt( v, 10 ) ];
						if ( t ) moveFieldTo( i, t.path );
					},
				} )
			);
		}

		function inspector() {
			if ( ! doc ) return null;

			var showingDoc = sel == null || ! selField;
			var showingLevel = showingDoc && depth > 0 && ! docOpen;
			var head;
			var body;

			if ( showingLevel ) {
				// Inside a container with nothing selected — usually because it
				// is empty. Showing the block's settings here reads as having
				// been sent back out, so describe where the canvas is instead.
				var here = crumbs[ crumbs.length - 1 ] || {};
				var inLayout = here.layout != null;
				head = el( 'div', { className: 'sb-insp__ident' },
					el( 'span', { className: 'sb-insp__chip', 'data-type': inLayout ? 'flexible' : 'repeater' },
						icon( typeIcon( inLayout ? 'flexible' : 'repeater' ) ) ),
					el( 'span', { className: 'sb-insp__text' },
						el( 'span', { className: 'sb-insp__title' }, inLayout ? here.sub : here.label ),
						el( 'span', { className: 'sb-insp__kind' }, inLayout
							/* translators: %s: the name of the flexible content field. */
							? sprintf( __( 'Layout of %s', 'syntaxionblocks' ), here.label )
							: __( 'Repeater subfields', 'syntaxionblocks' ) )
					)
				);
				body = el( 'div', { className: 'sb-insp__level' },
					el( 'p', null, levelFields.length
						? __( 'Select a field on the canvas to edit it.', 'syntaxionblocks' )
						: ( inLayout
							? __( 'This layout has no fields yet. Each row that uses it will show the fields you add here.', 'syntaxionblocks' )
							: __( 'This repeater has no subfields yet. Every row will show the fields you add here.', 'syntaxionblocks' ) ) ),
					el( 'button', {
						type: 'button', className: 'sb-btn sb-btn--primary sb-btn--sm',
						onClick: addField,
					}, icon( 'plus-alt2' ), __( 'Add field', 'syntaxionblocks' ) ),
					el( 'button', {
						type: 'button', className: 'sb-btn sb-btn--sm',
						onClick: editContainer,
					},
						/* translators: %s: the name of the repeater or flexible field being edited. */
						sprintf( __( 'Settings for %s', 'syntaxionblocks' ), here.label ) )
				);
			} else if ( showingDoc ) {
				head = el( 'div', { className: 'sb-insp__ident' },
					el( 'span', { className: 'sb-insp__chip' },
						icon( isOptions ? 'admin-settings' : deriveIcon( doc.fields ) ) ),
					el( 'span', { className: 'sb-insp__text' },
						el( 'span', { className: 'sb-insp__title' },
							doc.title || ( isOptions
								? __( 'Options page', 'syntaxionblocks' )
								: __( 'Block', 'syntaxionblocks' ) ) ),
						el( 'span', { className: 'sb-insp__kind' }, isOptions
							? __( 'Options page settings', 'syntaxionblocks' )
							: __( 'Block settings', 'syntaxionblocks' ) )
					)
				);
				body = el( BlockSettings, { value: doc, onChange: setDoc } );
			} else {
				var f = selField;
				var t = f.type;
				head = el( Fragment, null,
					el( 'div', { className: 'sb-insp__ident' },
						el( 'span', { className: 'sb-insp__chip', 'data-type': t },
							icon( typeIcon( t ) ) ),
						el( 'span', { className: 'sb-insp__text' },
							el( 'span', { className: 'sb-insp__title' },
								f.label || f.name || __( '(unnamed field)', 'syntaxionblocks' ) ),
							el( 'span', { className: 'sb-insp__kind' },
								/* translators: %s: a field type, e.g. "Text". */
								sprintf( __( '%s field', 'syntaxionblocks' ), typeLabel( t ) ) )
						)
					),
					el( 'div', { className: 'sb-seg sb-seg--fill' },
						el( 'button', {
							type: 'button',
							className: 'sb-seg__btn' + ( insTab === 'settings' ? ' is-active' : '' ),
							'aria-pressed': insTab === 'settings',
							onClick: function () { setInsTab( 'settings' ); },
						}, __( 'Settings', 'syntaxionblocks' ) ),
						el( 'button', {
							type: 'button',
							className: 'sb-seg__btn' + ( insTab === 'logic' ? ' is-active' : '' ),
							'aria-pressed': insTab === 'logic',
							onClick: function () { setInsTab( 'logic' ); },
						},
							__( 'Logic', 'syntaxionblocks' ),
							( f.conditions && f.conditions.length )
								? el( 'span', { className: 'sb-seg__count' },
									' ' + String( f.conditions.length ) )
								: null
						)
					)
				);

				if ( insTab === 'logic' ) {
					body = el( LogicPanel, {
						value: f.conditions,
						logic: f.conditionsLogic,
						siblings: levelFields.filter( function ( _, idx ) { return idx !== sel; } ),
						intro: depth > 0
							? __( 'Rules compare against the other fields inside this container. With no rules the field is always shown.', 'syntaxionblocks' )
							: ( isOptions
								? __( 'Rules compare against the other values on this page. With no rules the field is always shown.', 'syntaxionblocks' )
								: __( 'Rules compare against sibling fields in this block. With no rules the field is always shown.', 'syntaxionblocks' ) ),
						onChange: function ( rules ) { updateField( sel, Object.assign( {}, f, { conditions: rules } ) ); },
						onLogicChange: function ( v ) { updateField( sel, Object.assign( {}, f, { conditionsLogic: v } ) ); },
					} );
				} else {
					body = el( Fragment, null,
						el( FieldSettings, {
							value: f,
							canNest: canNest,
							onChange: function ( val ) { updateField( sel, val ); },
							onEnter: function () { enterField( sel, null ); },
							onAddChild: function () { addChildField( sel, null ); },
							onEnterLayout: function ( j ) { enterField( sel, j ); },
						} ),
						moveControl( sel )
					);
				}
			}

			var snippet;
			if ( showingLevel ) {
				snippet = here.layout != null
					? "syntaxionblocks_layout() === '" + ( here.layoutKey || '…' ) + "'"
					: "syntaxionblocks_sub_field( '…' )";
			} else if ( showingDoc ) {
				snippet = isOptions
					? "syntaxionblocks_option( '" + ( doc.slug || '…' ) + "', '…' )"
					: 'syntaxionblocks/' + ( doc.slug || '…' );
			} else if ( depth > 0 ) {
				snippet = "syntaxionblocks_sub_field( '" + ( selField.name || '…' ) + "' )";
			} else if ( isOptions ) {
				snippet = "syntaxionblocks_option( '" + ( doc.slug || '…' ) + "', '" + ( selField.name || '…' ) + "' )";
			} else {
				snippet = "syntaxionblocks_field( '" + ( selField.name || '…' ) + "' )";
			}

			return el( 'aside', { className: 'sb-insp' },
				el( PaneResizer, {
					which: 'insp', edge: 'left', width: paneW.insp,
					label: __( 'Resize the settings panel', 'syntaxionblocks' ),
					onChange: function ( w ) { resizePane( 'insp', w ); },
					onDone: persistPanes,
				} ),
				el( 'div', { className: 'sb-insp__head' }, head ),
				el( 'div', { className: 'sb-insp__body' }, body ),
				el( 'div', { className: 'sb-insp__foot' },
					el( 'code', { className: 'sb-insp__snippet', title: snippet }, snippet ) )
			);
		}

		/* ---- modals -------------------------------------------------------- */

		var exportModal = exportText != null
			? el( c.Modal, {
				title: __( 'Export to PHP', 'syntaxionblocks' ),
				onRequestClose: function () { setExportText( null ); },
				className: 'sb-modal sb-modal--export',
			},
				el( 'div', { className: 'sb-modal__body' },
					el( 'p', null, __( 'Paste this into your theme or a mu-plugin to register it in code. Code-registered blocks take precedence over the saved one.', 'syntaxionblocks' ) ),
					el( 'pre', { className: 'sb-code' }, exportText ),
					el( 'textarea', {
						id: 'sb-export-text',
						className: 'sb-code-copysource',
						readOnly: true,
						tabIndex: -1,
						'aria-hidden': 'true',
						value: exportText,
					} )
				),
				el( 'div', { className: 'sb-modal__foot' },
					el( 'button', {
						type: 'button', className: 'sb-btn sb-btn--primary sb-btn--lg',
						onClick: copyExport,
					}, copied ? __( 'Copied!', 'syntaxionblocks' ) : __( 'Copy to clipboard', 'syntaxionblocks' ) ),
					el( 'button', {
						type: 'button', className: 'sb-btn sb-btn--ghost sb-btn--lg',
						onClick: function () { setExportText( null ); },
					}, __( 'Close', 'syntaxionblocks' ) )
				)
			)
			: null;

		// Shared updated/created/skipped list. `future` phrases it as a preview.
		function importSummary( res, future ) {
			var w = future
				? { u: __( 'will be updated', 'syntaxionblocks' ), c: __( 'will be added', 'syntaxionblocks' ), s: __( 'will be skipped', 'syntaxionblocks' ) }
				: { u: __( 'updated', 'syntaxionblocks' ), c: __( 'created', 'syntaxionblocks' ), s: __( 'skipped', 'syntaxionblocks' ) };
			// Older result payloads carry no options or dropped keys; treat them
			// as empty rather than assuming the server is this version.
			var optCreated = res.optionsCreated || [];
			var optUpdated = res.optionsUpdated || [];
			var dropped = res.dropped || [];

			function row( key, n, what, names, cls ) {
				return el( 'li', { key: key, className: cls || null },
					el( 'span', { className: 'sb-summary__n' }, String( n ) ),
					el( 'span', { className: 'sb-summary__what' }, what ),
					names && names.length
						? el( 'code', { className: 'sb-summary__names' }, names.join( ', ' ) )
						: null
				);
			}

			return el( 'ul', { className: 'sb-summary' },
				row( 'u', res.updated.length, w.u, res.updated ),
				row( 'c', res.created.length, w.c, res.created, 'is-added' ),
				optUpdated.length
					? row( 'ou', optUpdated.length, __( 'options pages', 'syntaxionblocks' ) + ' ' + w.u, optUpdated )
					: null,
				optCreated.length
					? row( 'oc', optCreated.length, __( 'options pages', 'syntaxionblocks' ) + ' ' + w.c, optCreated, 'is-added' )
					: null,
				res.skipped.length
					? el( 'li', { key: 's', className: 'is-skipped' },
						el( 'span', { className: 'sb-summary__n' }, String( res.skipped.length ) ),
						el( 'span', { className: 'sb-summary__what' },
							w.s,
							el( 'span', { className: 'sb-summary__reasons' },
								res.skipped.map( function ( s, i ) {
									return el( 'span', { key: i, style: { display: 'block' } },
										( s.name || '?' ) + ' — ' + s.reason );
								} )
							)
						)
					)
					: null,
				/* Fields the free edition can't store, named individually. The
				   block still imports; this is what it imports without, and
				   saying so is the difference between a documented limit and a
				   file that quietly came out smaller than it went in. */
				dropped.length
					? el( 'li', { key: 'd', className: 'is-skipped' },
						el( 'span', { className: 'sb-summary__n' }, String( dropped.length ) ),
						el( 'span', { className: 'sb-summary__what' },
							future
								? __( 'fields will be left out', 'syntaxionblocks' )
								: __( 'fields left out', 'syntaxionblocks' ),
							el( 'span', { className: 'sb-summary__reasons' },
								dropped.map( function ( d, i ) {
									return el( 'span', { key: i, style: { display: 'block' } },
										( d.name || '?' ) + ' — ' + d.reason );
								} )
							)
						)
					)
					: null
			);
		}

		var confirmModal = pendingImport != null
			? ( function () {
				var p = pendingImport.preview;
				var willChange = p.created.length + p.updated.length
					+ ( p.optionsCreated || [] ).length + ( p.optionsUpdated || [] ).length;
				return el( c.Modal, {
					title: __( 'Review import', 'syntaxionblocks' ),
					onRequestClose: function () { setPendingImport( null ); },
					className: 'sb-modal sb-modal--import',
				},
					el( 'div', { className: 'sb-modal__body' },
						el( 'p', null,
							pendingImport.name
								? el( 'code', { className: 'sb-modal__file' }, pendingImport.name )
								: null,
							__( 'Blocks are matched by slug — existing ones are updated in place and new ones are added. Nothing else is removed.', 'syntaxionblocks' )
						),
						importSummary( p, true ),
						willChange === 0
							? el( 'p', { className: 'sb-modal__note' },
								__( 'Nothing in this file would change your blocks.', 'syntaxionblocks' ) )
							: null
					),
					el( 'div', { className: 'sb-modal__foot' },
						el( 'button', {
							type: 'button', className: 'sb-btn sb-btn--primary sb-btn--lg',
							disabled: importing || willChange === 0,
							onClick: confirmImport,
						}, importing ? __( 'Importing…', 'syntaxionblocks' ) : __( 'Import blocks', 'syntaxionblocks' ) ),
						el( 'button', {
							type: 'button', className: 'sb-btn sb-btn--ghost sb-btn--lg',
							disabled: importing,
							onClick: function () { setPendingImport( null ); },
						}, __( 'Cancel', 'syntaxionblocks' ) )
					)
				);
			} )()
			: null;

		var importModal = importResult != null
			? el( c.Modal, {
				title: __( 'Import complete', 'syntaxionblocks' ),
				onRequestClose: function () { setImportResult( null ); },
				className: 'sb-modal sb-modal--import',
			},
				el( 'div', { className: 'sb-modal__body' },
					el( 'p', null, __( 'Blocks are matched by slug — existing ones were updated in place, new ones were added. Nothing else was removed.', 'syntaxionblocks' ) ),
					importSummary( importResult, false ),
					el( 'p', { className: 'sb-modal__note' },
						__( 'Reload the block editor for the changes to appear in the inserter.', 'syntaxionblocks' ) )
				),
				el( 'div', { className: 'sb-modal__foot' },
					el( 'button', {
						type: 'button', className: 'sb-btn sb-btn--primary sb-btn--lg',
						onClick: function () { setImportResult( null ); },
					}, __( 'Done', 'syntaxionblocks' ) )
				)
			)
			: null;

		/* ---- shell --------------------------------------------------------- */

		return el( 'div', { className: 'sb-app' },
			el( 'header', { className: 'sb-app__bar' },
				el( 'div', { className: 'sb-brand' },
					el( 'span', { className: 'sb-brand__name' }, 'SyntaxionBlocks' ),
					VERSION ? el( 'span', { className: 'sb-brand__version' }, VERSION ) : null
				),
				el( 'div', { className: 'sb-app__spacer' } ),
				el( 'div', { className: 'sb-app__actions' },
					el( 'button', {
						type: 'button', className: 'sb-btn',
						disabled: importing,
						onClick: function () { if ( fileRef.current ) fileRef.current.click(); },
					}, icon( 'upload' ), __( 'Import', 'syntaxionblocks' ) ),
					el( 'input', {
						ref: fileRef, type: 'file', accept: 'application/json,.json',
						style: { display: 'none' }, onChange: previewImportFile,
					} ),
					el( 'button', {
						type: 'button', className: 'sb-btn', onClick: exportAll,
					}, icon( 'download' ), __( 'Export', 'syntaxionblocks' ) ),
					el( 'button', {
						type: 'button', className: 'sb-btn sb-btn--primary', onClick: startNew,
					}, icon( 'plus-alt2' ), isOptions
						? __( 'New options page', 'syntaxionblocks' )
						: __( 'New block', 'syntaxionblocks' ) )
				)
			),

			// Above the panes, so a message about the whole screen — an export with
			// nothing to export, a failed import — is visible with nothing open.
			notice
				? el( 'div', { className: 'sb-notices' },
					el( c.Notice, {
						status: notice.status,
						onRemove: function () { setNotice( null ); },
					}, notice.message )
				)
				: null,

			el( 'div', {
				className: 'sb-app__body',
				ref: bodyRef,
				style: { '--sb-rail-w': paneW.rail + 'px', '--sb-insp-w': paneW.insp + 'px' },
			},
				rail,
				canvas(),
				inspector()
			),

			exportModal,
			confirmModal,
			importModal
		);
	}

	/* ---- mount ---------------------------------------------------------- */

	var root = document.getElementById( 'syntaxionblocks-admin-root' );
	if ( root ) {
		if ( wp.element.createRoot ) {
			wp.element.createRoot( root ).render( el( App ) );
		} else {
			wp.element.render( el( App ), root );
		}
	}
} )( window.wp, window.SyntaxionBlocksAdmin || {} );
