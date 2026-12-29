<?php
/**
 * Default template for syntaxionblocks/card.
 * Override by copying to: yourtheme/syntaxionblocks/card.php
 *
 * In scope: $sb_attributes (array), $sb_content (string), $sb_block (WP_Block).
 * Plus helpers: syntaxionblocks_field(), syntaxionblocks_the_field(), syntaxionblocks_image(), syntaxionblocks_link(), syntaxionblocks_link_html().
 */

defined( 'ABSPATH' ) || exit;

$syntaxionblocks_image    = syntaxionblocks_image( 'image' );
$syntaxionblocks_featured = syntaxionblocks_field( 'featured' );
$syntaxionblocks_layout   = syntaxionblocks_field( 'layout', 'standard' );

$syntaxionblocks_classes = [ 'sb-card', 'sb-card--' . sanitize_html_class( $syntaxionblocks_layout ) ];
if ( $syntaxionblocks_featured ) {
	$syntaxionblocks_classes[] = 'is-featured';
}
?>
<div <?php echo wp_kses_data( get_block_wrapper_attributes( [ 'class' => implode( ' ', $syntaxionblocks_classes ) ] ) ); ?>>
	<?php if ( $syntaxionblocks_image ) : ?>
		<img
			class="sb-card__image"
			src="<?php echo esc_url( $syntaxionblocks_image['url'] ); ?>"
			alt="<?php echo esc_attr( $syntaxionblocks_image['alt'] ); ?>"
		/>
	<?php endif; ?>

	<div class="sb-card__body">
		<h3 class="sb-card__heading"><?php syntaxionblocks_the_field( 'heading' ); ?></h3>

		<?php if ( $syntaxionblocks_body = syntaxionblocks_field( 'body' ) ) : ?>
			<p class="sb-card__text"><?php echo esc_html( $syntaxionblocks_body ); ?></p>
		<?php endif; ?>


		<?php echo wp_kses_post( syntaxionblocks_link_html( 'cta', [ 'class' => 'sb-card__cta' ] ) ); ?>
	</div>
</div>
