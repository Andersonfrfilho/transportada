/**
 * Copyright (c) 2026 Ada Technology. MIT License.
 *
 * Desenho do PDF de comprovantes do portal: cópia do `trip-proof-pdf.gateway.ts` da API (spec 253),
 * mas a saída vai para um arquivo temporário e não para a memória — o `create-only` do bucket exige
 * tamanho e sha-256 antes do envio, e 500 fotos não cabem num buffer. A posição dos blocos vem de
 * `placeProofBlock`; a orientação EXIF o próprio `pdfkit` aplica ao desenhar JPEG.
 */
import { createWriteStream } from 'node:fs'
import { once } from 'node:events'

import PDFDocument from 'pdfkit'
import sharp from 'sharp'

import {
  PROOF_BLOCK_GAP_CM,
  PROOF_HEADER_HEIGHT_CM,
  PROOF_IMAGE_MIN_HEIGHT_CM,
  PROOF_INFO_HEIGHT_CM,
  PROOF_INITIAL_CURSOR,
  PROOF_PAGE_MARGIN_CM,
  PROOF_USABLE_WIDTH_CM,
  placeProofBlock,
  type ProofBlockPlacement,
  type ProofCursor,
  type ProofImageSize,
  resolveProofBlockHeightCm,
  resolveProofImageHeightCm,
  shouldRotateProofImage,
} from '../domain/proof-page.layout.js'
import {
  PROOF_REPORT_DRAWABLE_MIME_TYPES,
  PROOF_REPORT_FIELD_SEPARATOR,
  PROOF_REPORT_TEXT,
} from '../domain/contractor-proof-export-text.constant.js'
import { formatProofDateTime } from '../domain/contractor-proof-export-lines.policy.js'
import {
  PROOF_CARD_TEXT,
  PROOF_FOOTER_TEXT,
} from '../domain/contractor-proof-export-text.constant.js'
import { PROOF_ADA_LOGO_BASE64 } from '../domain/contractor-proof-ada-logo.constant.js'
import { PROOF_PLATFORM_LOGO_BASE64 } from '../domain/contractor-proof-platform-logo.constant.js'
import type {
  ProofInfoCard,
  ProofLetterhead,
  ProofObject,
  ProofPdfBlock,
} from '../domain/contractor-proof-export.types.js'

const ADA_LOGO = Buffer.from(PROOF_ADA_LOGO_BASE64, 'base64')
const PLATFORM_LOGO = Buffer.from(PROOF_PLATFORM_LOGO_BASE64, 'base64')
const POINTS_PER_CM = 72 / 2.54
const FONT_REGULAR = 'Helvetica'
const FONT_BOLD = 'Helvetica-Bold'
const RULE_COLOR = '#999999'
const TEXT_COLOR = '#000000'
const MARGIN_POINTS = PROOF_PAGE_MARGIN_CM * POINTS_PER_CM
const CONTENT_WIDTH_POINTS = PROOF_USABLE_WIDTH_CM * POINTS_PER_CM
const BODY_TOP_POINTS = (PROOF_PAGE_MARGIN_CM + PROOF_HEADER_HEIGHT_CM) * POINTS_PER_CM
const LOGO_HEIGHT_POINTS = 1 * POINTS_PER_CM
const FOOTER_OFFSET_POINTS = 1.6 * POINTS_PER_CM
const LINE_HEIGHT_POINTS = 11
const CARD_HEIGHT_POINTS = 117
const CARD_HEADER_HEIGHT_POINTS = 19
const CARD_ROW_HEIGHT_POINTS = 19.5
const CARD_PADDING_POINTS = 7
const CARD_COLUMNS = 3
const CARD_BORDER_COLOR = '#C7CDD4'
const CARD_BAND_COLOR = '#EEF1F4'
const CARD_BADGE_COLOR = '#1F2933'
const CARD_LABEL_COLOR = '#5F6B76'
const FONT_MONO = 'Courier'
const DEFAULT_EXIF_ORIENTATION = 1
const FIRST_TRANSPOSED_EXIF_ORIENTATION = 5
/** 1280 px cobrem a largura útil da A4 a ~190 dpi; o teto de 25 MB do bucket pede fotos pequenas. */
const EMBEDDED_IMAGE_MAX_SIDE_PX = 1280
const EMBEDDED_IMAGE_JPEG_QUALITY = 65
const EMBEDDED_IMAGE_BACKGROUND = '#ffffff'

type Document = PDFKit.PDFDocument
/** `openImage` existe no pdfkit, mas falta nos tipos instalados. */
type OpenedImage = {
  readonly height: number
  readonly orientation?: number
  readonly width: number
}
type ImageOpeningDocument = Document & { openImage(source: Buffer): OpenedImage }
type ImageSource = Parameters<Document['image']>[0]

export type RenderContractorProofPdfParams = {
  readonly blocks: readonly ProofPdfBlock[]
  readonly closingNote: string | undefined
  readonly exportedBy: string
  readonly generatedAt: Date
  readonly letterhead: ProofLetterhead
  readonly outputPath: string
  /** Lê os bytes da foto sob demanda: `undefined` quando o objeto sumiu do bucket. */
  readonly readImage: (object: ProofObject) => Promise<Uint8Array | undefined>
}

export type ContractorProofPdfRenderer = {
  render(params: RenderContractorProofPdfParams): Promise<void>
}

export function createContractorProofPdfRenderer(): ContractorProofPdfRenderer {
  return {
    render: async (input) => {
      const document = new PDFDocument({
        autoFirstPage: false,
        bufferPages: true,
        margin: 0,
        size: 'A4',
      })
      const output = createWriteStream(input.outputPath)
      const finished = once(output, 'finish')
      document.pipe(output)
      startPage({ document, letterhead: input.letterhead })

      let cursor = PROOF_INITIAL_CURSOR
      for (const block of input.blocks) {
        const drawn = await prepareBlock({ block, document, readImage: input.readImage })
        const placed = placeProofBlock({ blockHeightCm: drawn.blockHeightCm, cursor })
        cursor = placed.cursor
        if (placed.placement.pageNumber > document.bufferedPageRange().count) {
          startPage({ document, letterhead: input.letterhead })
        }
        drawBlock({ block, document, drawn, placement: placed.placement })
      }

      if (input.closingNote !== undefined) {
        drawClosingNote({ cursor, document, letterhead: input.letterhead, text: input.closingNote })
      }
      stampFooters({
        document,
        exportedBy: input.exportedBy,
        generatedAt: input.generatedAt,
      })
      document.end()
      await finished
    },
  }
}

type PreparedBlock = {
  readonly blockHeightCm: number
  readonly image: OpenedImage | undefined
  readonly placeholder: string | undefined
}

/** A imagem é lida uma de cada vez e só aqui: um lote de comprovantes não cabe todo na memória. */
async function prepareBlock(input: {
  readonly block: ProofPdfBlock
  readonly document: Document
  readonly readImage: RenderContractorProofPdfParams['readImage']
}): Promise<PreparedBlock> {
  const { block, document } = input
  const unavailable = {
    blockHeightCm: resolveProofBlockHeightCm(PROOF_IMAGE_MIN_HEIGHT_CM),
    image: undefined,
    placeholder: PROOF_REPORT_TEXT.imageUnavailable,
  }
  if (!PROOF_REPORT_DRAWABLE_MIME_TYPES.has(block.image.mimeType)) return unavailable

  try {
    const bytes = await input.readImage(block.image)
    if (bytes === undefined) return unavailable
    const image = (document as ImageOpeningDocument).openImage(await shrinkProofImage(bytes))
    const imageHeightCm = resolveProofImageHeightCm(readOrientedSize(image))
    return {
      blockHeightCm: resolveProofBlockHeightCm(imageHeightCm),
      image,
      placeholder: undefined,
    }
  } catch {
    return unavailable
  }
}

/** Aplica a orientação EXIF, reduz e recomprime em JPEG: o PDF carrega a cópia, nunca o original. */
async function shrinkProofImage(bytes: Uint8Array): Promise<Buffer> {
  return sharp(bytes)
    .rotate()
    .resize({
      fit: 'inside',
      height: EMBEDDED_IMAGE_MAX_SIDE_PX,
      width: EMBEDDED_IMAGE_MAX_SIDE_PX,
      withoutEnlargement: true,
    })
    .flatten({ background: EMBEDDED_IMAGE_BACKGROUND })
    .jpeg({ quality: EMBEDDED_IMAGE_JPEG_QUALITY })
    .toBuffer()
}

/** O objeto de `openImage` é o que `image()` aceita, só não está nos tipos. */
function toImageSource(image: OpenedImage): ImageSource {
  return image as unknown as ImageSource
}

function readOrientedSize(image: OpenedImage): ProofImageSize {
  const { orientation = DEFAULT_EXIF_ORIENTATION } = image
  const isTransposed = orientation >= FIRST_TRANSPOSED_EXIF_ORIENTATION
  return isTransposed
    ? { heightPx: image.width, widthPx: image.height }
    : { heightPx: image.height, widthPx: image.width }
}

function startPage(input: {
  readonly document: Document
  readonly letterhead: ProofLetterhead
}): void {
  const { document, letterhead } = input
  document.addPage()
  let textLeft = MARGIN_POINTS
  {
    try {
      document.image(
        Buffer.from(letterhead.logoBytes ?? PLATFORM_LOGO),
        MARGIN_POINTS,
        MARGIN_POINTS,
        {
          fit: [LOGO_HEIGHT_POINTS * 2, LOGO_HEIGHT_POINTS],
        },
      )
      textLeft += LOGO_HEIGHT_POINTS * 2 + 8
    } catch {
      // Logo corrompido não derruba o relatório: segue só com o nome.
    }
  }
  document.font(FONT_BOLD).fontSize(10).fillColor(TEXT_COLOR)
  document.text(letterhead.legalName, textLeft, MARGIN_POINTS + 2, { lineBreak: false })
  document.font(FONT_REGULAR).fontSize(8)
  document.text(letterhead.taxLine, textLeft, MARGIN_POINTS + 2 + LINE_HEIGHT_POINTS + 2, {
    lineBreak: false,
  })
  if (letterhead.contactLine !== undefined) {
    document.font(FONT_REGULAR).fontSize(7.5).fillColor(CARD_LABEL_COLOR)
    document.text(
      letterhead.contactLine,
      textLeft,
      MARGIN_POINTS + 2 + 2 * (LINE_HEIGHT_POINTS + 2),
      {
        ellipsis: true,
        height: 10,
        lineBreak: false,
        width: MARGIN_POINTS + CONTENT_WIDTH_POINTS - textLeft,
      },
    )
    document.fillColor(TEXT_COLOR)
  }
}

function drawBlock(input: {
  readonly block: ProofPdfBlock
  readonly document: Document
  readonly drawn: PreparedBlock
  readonly placement: ProofBlockPlacement
}): void {
  const { block, document, drawn, placement } = input
  const top = BODY_TOP_POINTS + placement.topCm * POINTS_PER_CM

  document.font(FONT_REGULAR).fontSize(8).fillColor(TEXT_COLOR)
  if (block.card !== undefined) drawCard({ card: block.card, document, top })
  else
    block.infoLines.forEach((line, index) => {
      document.font(index === 0 ? FONT_BOLD : FONT_REGULAR)
      document.text(line, MARGIN_POINTS, top + index * LINE_HEIGHT_POINTS, {
        ellipsis: true,
        height: LINE_HEIGHT_POINTS,
        lineBreak: false,
        width: CONTENT_WIDTH_POINTS,
      })
    })

  const imageTop = BODY_TOP_POINTS + placement.imageTopCm * POINTS_PER_CM
  const imageHeight =
    (placement.blockHeightCm - PROOF_INFO_HEIGHT_CM - PROOF_BLOCK_GAP_CM) * POINTS_PER_CM
  if (drawn.image === undefined) {
    drawPlaceholder({ document, height: imageHeight, text: drawn.placeholder ?? '', top: imageTop })
    return
  }
  try {
    drawImage({ document, height: imageHeight, image: drawn.image, top: imageTop })
  } catch {
    drawPlaceholder({
      document,
      height: imageHeight,
      text: PROOF_REPORT_TEXT.imageUnavailable,
      top: imageTop,
    })
  }
}

/** Título e selo numa faixa, campos rotulados em três colunas com divisões finas e a chave de acesso no pé. */
function drawCard(input: {
  readonly card: ProofInfoCard
  readonly document: Document
  readonly top: number
}): void {
  const { card, document, top } = input
  const left = MARGIN_POINTS
  const width = CONTENT_WIDTH_POINTS
  document.save()
  document.lineWidth(0.5).strokeColor(CARD_BORDER_COLOR)
  document.rect(left, top, width, CARD_HEIGHT_POINTS).stroke()
  document.rect(left, top, width, CARD_HEADER_HEIGHT_POINTS).fillColor(CARD_BAND_COLOR).fill()
  document.rect(left, top, width, CARD_HEADER_HEIGHT_POINTS).stroke()

  document.font(FONT_BOLD).fontSize(10).fillColor(TEXT_COLOR)
  const titleTop = top + 5
  document.font(FONT_BOLD).fontSize(7.5)
  const badgeWidth = document.widthOfString(card.badge) + 12
  document.font(FONT_BOLD).fontSize(10)
  document.text(card.title, left + CARD_PADDING_POINTS, titleTop, {
    ellipsis: true,
    height: 12,
    lineBreak: false,
    width: width - 3 * CARD_PADDING_POINTS - badgeWidth,
  })
  document.font(FONT_BOLD).fontSize(7.5)
  const badgeLeft = left + width - CARD_PADDING_POINTS - badgeWidth
  document
    .roundedRect(badgeLeft, top + 3.5, badgeWidth, 12, 2)
    .fillColor(CARD_BADGE_COLOR)
    .fill()
  document.fillColor('#FFFFFF')
  document.text(card.badge, badgeLeft + 6, top + 6.5, { lineBreak: false })

  const columnWidth = (width - 2 * CARD_PADDING_POINTS) / CARD_COLUMNS
  card.rows.forEach((row, rowIndex) => {
    const rowTop = top + CARD_HEADER_HEIGHT_POINTS + rowIndex * CARD_ROW_HEIGHT_POINTS
    if (rowIndex > 0) {
      document
        .moveTo(left, rowTop)
        .lineTo(left + width, rowTop)
        .strokeColor(CARD_BORDER_COLOR)
        .stroke()
    }
    let column = 0
    for (const cell of row) {
      const cellLeft = left + CARD_PADDING_POINTS + column * columnWidth
      const cellWidth = cell.span * columnWidth - 6
      document.font(FONT_REGULAR).fontSize(6.5).fillColor(CARD_LABEL_COLOR)
      document.text(cell.label.toUpperCase(), cellLeft, rowTop + 3, {
        ellipsis: true,
        height: 8,
        lineBreak: false,
        width: cellWidth,
      })
      document.font(FONT_BOLD).fontSize(8.5).fillColor(TEXT_COLOR)
      document.text(cell.value, cellLeft, rowTop + 11, {
        ellipsis: true,
        height: 9,
        lineBreak: false,
        width: cellWidth,
      })
      column += cell.span
    }
  })

  const keyTop = top + CARD_HEADER_HEIGHT_POINTS + card.rows.length * CARD_ROW_HEIGHT_POINTS
  document
    .moveTo(left, keyTop)
    .lineTo(left + width, keyTop)
    .strokeColor(CARD_BORDER_COLOR)
    .stroke()
  document.font(FONT_REGULAR).fontSize(6.5).fillColor(CARD_LABEL_COLOR)
  document.text(PROOF_CARD_TEXT.accessKey.toUpperCase(), left + CARD_PADDING_POINTS, keyTop + 3, {
    lineBreak: false,
  })
  document.font(FONT_MONO).fontSize(8.5).fillColor(TEXT_COLOR)
  document.text(card.accessKey ?? '—', left + CARD_PADDING_POINTS, keyTop + 11, {
    ellipsis: true,
    height: 9,
    lineBreak: false,
    width: width - 2 * CARD_PADDING_POINTS,
  })
  document.restore()
  document.fillColor(TEXT_COLOR)
}

function drawClosingNote(input: {
  readonly cursor: ProofCursor
  readonly document: Document
  readonly letterhead: ProofLetterhead
  readonly text: string
}): void {
  const { document } = input
  const placed = placeProofBlock({ blockHeightCm: PROOF_INFO_HEIGHT_CM, cursor: input.cursor })
  if (placed.placement.pageNumber > document.bufferedPageRange().count) {
    startPage({ document, letterhead: input.letterhead })
  }
  document.font(FONT_BOLD).fontSize(9).fillColor(TEXT_COLOR)
  document.text(
    input.text,
    MARGIN_POINTS,
    BODY_TOP_POINTS + placed.placement.topCm * POINTS_PER_CM,
    { width: CONTENT_WIDTH_POINTS },
  )
}

function drawImage(input: {
  readonly document: Document
  readonly height: number
  readonly image: OpenedImage
  readonly top: number
}): void {
  const { document, height, image, top } = input
  const centerX = MARGIN_POINTS + CONTENT_WIDTH_POINTS / 2
  const centerY = top + height / 2
  if (!shouldRotateProofImage(readOrientedSize(image))) {
    document.image(toImageSource(image), MARGIN_POINTS, top, {
      align: 'center',
      fit: [CONTENT_WIDTH_POINTS, height],
      valign: 'center',
    })
    return
  }
  document.save()
  try {
    document.rotate(90, { origin: [centerX, centerY] })
    document.image(toImageSource(image), centerX - height / 2, centerY - CONTENT_WIDTH_POINTS / 2, {
      align: 'center',
      fit: [height, CONTENT_WIDTH_POINTS],
      valign: 'center',
    })
  } finally {
    document.restore()
  }
}

function drawPlaceholder(input: {
  readonly document: Document
  readonly height: number
  readonly text: string
  readonly top: number
}): void {
  const { document, height, text, top } = input
  document
    .rect(MARGIN_POINTS, top, CONTENT_WIDTH_POINTS, height)
    .lineWidth(0.5)
    .strokeColor(RULE_COLOR)
    .dash(2, { space: 2 })
    .stroke()
  document.undash()
  document.font(FONT_REGULAR).fontSize(9).fillColor(RULE_COLOR)
  document.text(text, MARGIN_POINTS, top + height / 2 - 5, {
    align: 'center',
    lineBreak: false,
    width: CONTENT_WIDTH_POINTS,
  })
  document.fillColor(TEXT_COLOR)
}

function stampFooters(input: {
  readonly document: Document
  readonly exportedBy: string
  readonly generatedAt: Date
}): void {
  const { document, exportedBy, generatedAt } = input
  const range = document.bufferedPageRange()
  const left = [
    `${PROOF_REPORT_TEXT.exportedBy} ${exportedBy}`,
    `${PROOF_REPORT_TEXT.generatedAt} ${formatProofDateTime(generatedAt)}`,
  ].join(PROOF_REPORT_FIELD_SEPARATOR)
  const top = document.page.height - FOOTER_OFFSET_POINTS
  const year = formatProofDateTime(generatedAt).slice(6, 10)
  const systemText = PROOF_FOOTER_TEXT.system
  const ownerText = `© ${year} ${PROOF_FOOTER_TEXT.owner}. ${PROOF_FOOTER_TEXT.rights}`

  for (let index = 0; index < range.count; index += 1) {
    document.switchToPage(range.start + index)
    const brandTop = top + 16
    document
      .moveTo(MARGIN_POINTS, brandTop - 3)
      .lineTo(MARGIN_POINTS + CONTENT_WIDTH_POINTS, brandTop - 3)
      .lineWidth(0.5)
      .strokeColor(CARD_BORDER_COLOR)
      .stroke()
    // Cada logo vem colado no texto que representa: Transportada + nome do sistema, depois Ada + copyright.
    document.font(FONT_REGULAR).fontSize(6.5).fillColor(CARD_LABEL_COLOR)
    let cursor = MARGIN_POINTS
    for (const part of [
      { logo: PLATFORM_LOGO, text: systemText },
      { logo: ADA_LOGO, text: ownerText },
    ]) {
      try {
        document.image(part.logo, cursor, brandTop, { fit: [16, 14] })
      } catch {
        // Logo da marca corrompido não derruba o relatório.
      }
      document.text(part.text, cursor + 20, brandTop + 4, { lineBreak: false })
      cursor += 20 + document.widthOfString(part.text) + 16
    }
    document.font(FONT_REGULAR).fontSize(7).fillColor(TEXT_COLOR)
    document.text(left, MARGIN_POINTS, top, { lineBreak: false })
    document.text(
      `${PROOF_REPORT_TEXT.pageLabel} ${index + 1} ${PROOF_REPORT_TEXT.pageOf} ${range.count}`,
      MARGIN_POINTS,
      top,
      { align: 'right', lineBreak: false, width: CONTENT_WIDTH_POINTS },
    )
  }
  document.flushPages()
}
