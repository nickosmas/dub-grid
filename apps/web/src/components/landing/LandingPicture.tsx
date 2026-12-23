type PictureName = string;

/**
 * One of the app's own screens, captured as markup (see captures/README.md).
 * The captures are generated files in this repository, never user input.
 */
export function LandingPicture({ html, name }: { html: string; name: PictureName }) {
  return (
    <div
      className={`landing-picture landing-size-${name}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
