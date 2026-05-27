import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { WillView } from '../wills/will.types';

/**
 * Will document generator (Part 5).
 *
 * Produces a clean, properly-sectioned PDF from the real will data.
 * The controller only calls this AFTER the Part 4 validity gate
 * passes -- this class assumes a complete will and does not re-check.
 */
@Injectable()
export class WillDocumentService {
  /** Render the will to a PDF buffer. */
  async generatePdf(will: WillView): Promise<Buffer> {
    const doc = new PDFDocument({ size: 'A4', margin: 64 });
    const chunks: Buffer[] = [];
    doc.on('data', (c) => chunks.push(c));

    const done = new Promise<Buffer>((resolve) => {
      doc.on('end', () => resolve(Buffer.concat(chunks)));
    });

    this.render(doc, will);
    doc.end();
    return done;
  }

  private render(doc: PDFKit.PDFDocument, will: WillView) {
    const t = will.testator;

    // ---- title ----
    doc.fontSize(20).font('Helvetica-Bold')
      .text('LAST WILL AND TESTAMENT', { align: 'center' });
    doc.moveDown(0.3);
    doc.fontSize(12).font('Helvetica')
      .text(`of ${t.fullName ?? ''}`, { align: 'center' });
    doc.moveDown(1.5);

    // ---- 1. declaration ----
    this.heading(doc, '1. Declaration');
    doc.font('Helvetica').fontSize(11).text(
      `I, ${t.fullName}, aged ${t.age} years, residing at ${t.address}, ` +
      `being of sound mind and memory, do hereby make, publish and declare ` +
      `this to be my Last Will and Testament.`,
      { align: 'justify' },
    );
    doc.moveDown(0.8);

    // ---- 2. revocation ----
    this.heading(doc, '2. Revocation');
    doc.font('Helvetica').fontSize(11).text(will.revocationText, { align: 'justify' });
    doc.moveDown(0.8);

    // ---- 3. distribution of assets ----
    this.heading(doc, '3. Distribution of Assets');
    will.assets.forEach((a, i) => {
      doc.font('Helvetica-Bold').fontSize(11)
        .text(`3.${i + 1}  ${a.description}` +
          (a.estValue != null ? `  (estimated value: Rs. ${a.estValue.toLocaleString('en-IN')})` : ''));
      a.shares.forEach((s) => {
        doc.font('Helvetica').fontSize(11)
          .text(`      \u2022 ${s.percentage}% to ${s.beneficiaryName}`, { indent: 10 });
      });
      doc.moveDown(0.3);
    });
    doc.moveDown(0.5);

    // ---- 4. executor ----
    this.heading(doc, '4. Executor');
    doc.font('Helvetica').fontSize(11).text(
      `I appoint ${will.executor?.name}` +
      (will.executor?.relationship ? ` (my ${will.executor.relationship})` : '') +
      ` as the Executor of this Will, to carry out its terms.`,
      { align: 'justify' },
    );
    doc.moveDown(0.8);

    // ---- 5. guardian (only if present) ----
    if (will.guardian) {
      this.heading(doc, '5. Guardian');
      doc.font('Helvetica').fontSize(11).text(
        `I appoint ${will.guardian.name}` +
        (will.guardian.relationship ? ` (my ${will.guardian.relationship})` : '') +
        ` as the Guardian of my minor children.`,
        { align: 'justify' },
      );
      doc.moveDown(0.8);
    }

    // ---- signature section ----
    const secNo = will.guardian ? 6 : 5;
    this.heading(doc, `${secNo}. Signatures`);
    doc.font('Helvetica').fontSize(11).text(
      `Signed at ${will.signature.place} on ${will.signature.date}.`,
    );
    doc.moveDown(1.5);

    doc.text('_______________________________');
    doc.text(`${t.fullName} (Testator)`);
    doc.moveDown(1.2);

    doc.font('Helvetica-Bold').fontSize(11).text('Witnesses');
    doc.font('Helvetica').fontSize(11).text(
      'Signed by the testator in our presence, and by us in the presence ' +
      'of the testator:',
    );
    doc.moveDown(0.8);
    will.witnesses.forEach((w, i) => {
      doc.text('_______________________________');
      doc.text(`${i + 1}. ${w.name}` + (w.address ? `, ${w.address}` : ''));
      doc.moveDown(0.8);
    });
  }

  private heading(doc: PDFKit.PDFDocument, text: string) {
    doc.font('Helvetica-Bold').fontSize(13).text(text);
    doc.moveDown(0.3);
  }
}
