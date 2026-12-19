// jsPDF loads html2canvas, DOMPurify and canvg on demand, for its HTML and canvas features. Endstate
// never uses those (pdf.ts hands it SVG through svg2pdf.js), so vite.config.ts points the three
// imports here: they are not bundled, and their code and licences do not ship.
const unused = () => {
  throw new Error('This jsPDF feature is not part of Endstate.');
};
export default unused;
