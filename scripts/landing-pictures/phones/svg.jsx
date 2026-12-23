// react-native-svg, drawn with the browser's own elements.
import { svgElement } from "./native-stand-ins.jsx";

export const Svg = svgElement("svg");
export default Svg;
export const Circle = svgElement("circle");
export const ClipPath = svgElement("clipPath");
export const Defs = svgElement("defs");
export const Ellipse = svgElement("ellipse");
export const G = svgElement("g");
export const Line = svgElement("line");
export const LinearGradient = svgElement("linearGradient");
export const Mask = svgElement("mask");
export const Path = svgElement("path");
export const Pattern = svgElement("pattern");
export const Polygon = svgElement("polygon");
export const RadialGradient = svgElement("radialGradient");
export const Rect = svgElement("rect");
export const Stop = svgElement("stop");
export const Text = svgElement("text");
export const Use = svgElement("use");
export const SvgXml = nothing;

function nothing() {
  return null;
}
