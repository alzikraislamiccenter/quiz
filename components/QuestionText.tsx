export default function QuestionText({ text }: { text: string }) {
  return <>{text.split(/(«[^»]+»)/g).map((part, index) =>
    part.startsWith("«") && part.endsWith("»")
      ? <bdi className="arabic-quote" lang="ar" dir="rtl" key={index}>{part}</bdi>
      : part
  )}</>;
}
