<?php
/**
 * Example block. This is how a theme/mu-plugin defines blocks. Move this kind of
 * call into your theme's functions.php (hooked before `init`) and delete this file.
 */

defined( 'ABSPATH' ) || exit;

syntaxionblocks_register_block( [
	'name'        => 'card',
	'title'       => 'SB Card',
	'icon'        => 'index-card',
	'category'    => 'widgets',
	'description' => 'Image, heading, body and a call-to-action.',
	'supports'    => [ 'align' => [ 'wide', 'full' ] ],
	'template'    => SYNTAXIONBLOCKS_DIR . 'examples/templates/card.php',
	'fields'      => [
		[ 'name' => 'image', 'label' => 'Image', 'type' => 'image' ],
		[ 'name' => 'heading', 'label' => 'Heading', 'type' => 'text', 'default' => 'Card heading' ],
		[ 'name' => 'body', 'label' => 'Body', 'type' => 'textarea' ],
		[ 'name' => 'featured', 'label' => 'Featured', 'type' => 'toggle', 'default' => false ],
		[
			'name'    => 'layout',
			'label'   => 'Layout',
			'type'    => 'select',
			'default' => 'standard',
			'options' => [
				[ 'value' => 'standard', 'label' => 'Standard' ],
				[ 'value' => 'overlay', 'label' => 'Overlay' ],
			],
		],
		[ 'name' => 'cta', 'label' => 'Button', 'type' => 'link' ],
	],
] );
