import { CHECK_ICONS } from "./check-icons.gen"

/** 检查页签里的彩色小图标（同步自线上的 SVG） */
export function CheckIcon(props: { name: keyof typeof CHECK_ICONS; className?: string }) {
  const icon = CHECK_ICONS[props.name]
  return <svg className={props.className} viewBox={icon.viewBox} fill="none" xmlns="http://www.w3.org/2000/svg" dangerouslySetInnerHTML={{ __html: icon.html }} />
}

export function WarningCircle(props: { className?: string }) {
  return (
    <svg className={props.className} viewBox="0 0 20 20" fill="none">
      <path
        d="M10.0002 0.833008C15.0628 0.833008 19.1668 4.93706 19.1668 9.99967C19.1668 15.0623 15.0628 19.1663 10.0002 19.1663C4.93755 19.1663 0.833496 15.0623 0.833496 9.99967C0.833496 4.93706 4.93755 0.833008 10.0002 0.833008ZM10.0978 12.5827C9.54563 12.5827 9.09778 13.0307 9.09766 13.5828C9.09766 14.1351 9.54555 14.583 10.0978 14.583C10.6501 14.583 11.098 14.1351 11.098 13.5828C11.0979 13.0307 10.65 12.5827 10.0978 12.5827ZM10.0002 5.41634C9.54006 5.41634 9.16705 5.78962 9.16683 6.24967V10.5002C9.16705 10.9602 9.54006 11.3335 10.0002 11.3335C10.4604 11.3335 10.8335 10.9596 10.8335 10.4993V6.24886C10.8331 5.789 10.4601 5.41634 10.0002 5.41634Z"
        fill="currentColor"
      />
    </svg>
  )
}
