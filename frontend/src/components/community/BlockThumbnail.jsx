import { useEffect, useRef, useState } from 'react'
import { sharedBlockHtml } from '../../utils/componentExport.js'
import { STATIC_HTML_SANDBOX } from '../../utils/htmlRuntime.js'

// A narrower block is shown in the middle instead of blown up.
const MIN_WIDTH = 280

// A shared block on its card: laid out at the width its author gave it, and
// scaled so that it reaches both edges of the card.
export default function BlockThumbnail({ component }) {
  const boxRef = useRef(null)
  const [box, setBox] = useState({ width: 360, height: 194 })

  useEffect(() => {
    const element = boxRef.current
    const update = () => {
      if (element.clientWidth) setBox({ width: element.clientWidth, height: element.clientHeight })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const natural = component.natural_width || box.width
  const width = Math.max(natural, MIN_WIDTH)
  const scale = box.width / width
  const css = `html{height:100%}body{margin:0;min-height:100%;display:grid;align-content:safe center;justify-content:center;grid-template-columns:${natural}px;overflow:hidden;font-family:system-ui}`

  return (
    <span ref={boxRef} className="st-block-thumb">
      <iframe
        title={component.title}
        srcDoc={`<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}</style></head><body><div>${sharedBlockHtml(component)}</div></body></html>`}
        sandbox={STATIC_HTML_SANDBOX}
        loading="lazy"
        tabIndex={-1}
        className="st-block-frame"
        style={{ width, height: Math.ceil(box.height / scale), transform: `scale(${scale})`, transformOrigin: 'top left' }}
      />
    </span>
  )
}
