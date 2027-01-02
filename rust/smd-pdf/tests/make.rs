//! Native tests: make PDFs with the app's fonts and check them with poppler (pdftotext) when it is installed.
use std::process::Command;

const FONT_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../marketing/pamphlets/fonts/");

fn fonts() -> Vec<Vec<u8>> {
    ["Inter-400.ttf", "Inter-700.ttf", "NotoSansDevanagari-400.ttf", "NotoSansDevanagari-700.ttf", "NotoSansTelugu-400.ttf", "NotoSansTelugu-700.ttf"]
        .iter().map(|f| std::fs::read(format!("{FONT_DIR}{f}")).expect("font")).collect()
}
const FONTS: &str = r#""fonts":{"regular":[0,2,4],"bold":[1,3,5]}"#;

fn out(name: &str, pdf: &[u8]) -> String {
    let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/target/test-pdfs");
    std::fs::create_dir_all(dir).unwrap();
    let p = format!("{dir}/{name}.pdf");
    std::fs::write(&p, pdf).unwrap();
    p
}
fn text(path: &str) -> Option<String> {
    let o = Command::new("pdftotext").args(["-layout", path, "-"]).output().ok()?;
    if !o.status.success() { panic!("pdftotext failed: {}", String::from_utf8_lossy(&o.stderr)); }
    Some(String::from_utf8_lossy(&o.stdout).into_owned())
}
fn pages(path: &str) -> Option<usize> {
    let o = Command::new("pdfinfo").arg(path).output().ok()?;
    String::from_utf8_lossy(&o.stdout).lines().find(|l| l.starts_with("Pages:")).and_then(|l| l[6..].trim().parse().ok())
}

#[test]
fn latin_text_is_embedded_and_extractable() {
    let doc = format!(r##"{{{FONTS},"title":"Test","blocks":[
        {{"t":"text","text":"Amoxicillin 500 mg three times daily","size":12,"b":true}},
        {{"t":"text","runs":[{{"s":"Take after food. "}},{{"s":"Stop if rash.","b":true,"color":"#b00020"}}]}}]}}"##);
    let pdf = smd_pdf::run(&doc, &fonts()).expect("pdf");
    assert!(pdf.starts_with(b"%PDF-"));
    let p = out("latin", &pdf);
    if let Some(t) = text(&p) {
        assert!(t.contains("Amoxicillin 500 mg three times daily"), "{t}");
        assert!(t.contains("Take after food. Stop if rash."), "{t}");
    }
    assert!(pdf.len() < 60_000, "subset fonts keep it small: {} bytes", pdf.len());
}

#[test]
fn hindi_and_telugu_are_shaped_and_copy_back() {
    let doc = format!(r#"{{{FONTS},"blocks":[
        {{"t":"text","text":"खाना खाने के बाद लें"}},
        {{"t":"text","text":"భోజనం తర్వాత తీసుకోండి"}},
        {{"t":"text","text":"Paracetamol 650 mg - बुखार में"}},
        {{"t":"text","text":"किडनी की स्त्री रोग विशेषज्ञ से जाँच"}},
        {{"t":"text","text":"క్షయ వ్యాధి శ్రద్ధ"}}]}}"#);
    let pdf = smd_pdf::run(&doc, &fonts()).expect("pdf");
    let p = out("indic", &pdf);
    if let Some(t) = text(&p) {
        assert!(t.contains("खाना खाने के बाद लें"), "{t}");
        assert!(t.contains("భోజనం తర్వాత తీసుకోండి"), "{t}");
        assert!(t.contains("Paracetamol 650 mg - बुखार में"), "{t}");
        assert!(t.contains("किडनी की स्त्री रोग विशेषज्ञ से जाँच"), "{t}");
        assert!(t.contains("క్షయ వ్యాధి శ్రద్ధ"), "{t}");
    }
}

#[test]
fn missing_glyph_is_an_error_so_the_app_falls_back() {
    let doc = format!(r#"{{{FONTS},"blocks":[{{"t":"text","text":"Patient: 王"}}]}}"#);
    assert_eq!(smd_pdf::run(&doc, &fonts()).unwrap_err(), "missing_glyph: U+738B");
}

#[test]
fn long_text_wraps_and_paginates_with_footer() {
    let para = "Monitor renal function, potassium and blood pressure every week for the first month. ".repeat(12);
    let blocks: Vec<String> = (0..12).map(|i| format!(r#"{{"t":"text","text":"{i}. {para}","after":6}}"#)).collect();
    let doc = format!(r#"{{{FONTS},"footer":{{"text":"Page {{p}} of {{n}}","align":"center"}},"blocks":[{}]}}"#, blocks.join(","));
    let pdf = smd_pdf::run(&doc, &fonts()).expect("pdf");
    let p = out("long", &pdf);
    let n = pages(&p);
    if let Some(n) = n {
        assert!(n >= 3, "pages {n}");
        let t = text(&p).unwrap();
        assert!(t.contains(&format!("Page 1 of {n}")) && t.contains(&format!("Page {n} of {n}")), "{t}");
        // no line runs past the right margin: every word is whole
        assert!(!t.contains("potas\n"), "words are not split");
    }
}

#[test]
fn table_with_header_repeats_on_each_page() {
    let mut rows = vec![r##"{"cells":[{"text":"Drug","b":true},{"text":"Dose","b":true},{"text":"Days","b":true}],"fill":"#eef2f5"}"##.to_string()];
    for i in 0..90 { rows.push(format!(r#"{{"cells":[{{"text":"Drug number {i}"}},{{"text":"{i} mg twice daily"}},{{"text":"5","align":"right"}}]}}"#)); }
    let doc = format!(r#"{{{FONTS},"blocks":[{{"t":"table","cols":[3,3,1],"header":1,"rows":[{}]}}]}}"#, rows.join(","));
    let pdf = smd_pdf::run(&doc, &fonts()).expect("pdf");
    let p = out("table", &pdf);
    if let (Some(n), Some(t)) = (pages(&p), text(&p)) {
        assert!(n >= 2, "pages {n}");
        assert_eq!(t.matches("Drug ").filter(|_| true).count() >= 90, true);
        assert_eq!(t.lines().filter(|l| l.trim_start().starts_with("Drug") && l.contains("Dose") && l.contains("Days")).count(), n, "header on every page:\n{t}");
        assert!(t.contains("Drug number 89"));
    }
}

#[test]
fn png_image_with_alpha_and_bad_documents() {
    // 2x1 PNG, RGBA, one transparent pixel
    let png_b64 = {
        let mut v = Vec::new();
        {
            let mut e = png::Encoder::new(&mut v, 2, 1);
            e.set_color(png::ColorType::Rgba);
            e.set_depth(png::BitDepth::Eight);
            let mut w = e.write_header().unwrap();
            w.write_image_data(&[255, 0, 0, 255, 0, 0, 255, 0]).unwrap();
        }
        use base64::Engine;
        base64::engine::general_purpose::STANDARD.encode(v)
    };
    let doc = format!(r#"{{{FONTS},"blocks":[{{"t":"image","data":"{png_b64}","w":120,"align":"center"}},{{"t":"rule"}},{{"t":"table","cols":[1,1],"border":0,"rows":[{{"cells":[{{"blocks":[{{"t":"image","data":"{png_b64}","w":40}}]}},{{"text":"QR right of it"}}]}}]}}]}}"#);
    let pdf = smd_pdf::run(&doc, &fonts()).expect("pdf");
    let s = String::from_utf8_lossy(&pdf);
    assert!(s.contains("/SMask"), "alpha kept as a soft mask");
    assert!(smd_pdf::run("{", &fonts()).unwrap_err().starts_with("bad_document"));
    assert!(smd_pdf::run(r#"{"fonts":{"regular":[9]},"blocks":[]}"#, &fonts()).unwrap_err().starts_with("no_font"));
    assert!(smd_pdf::run(&format!(r#"{{{FONTS},"blocks":[{{"t":"image","data":"AAAA","w":10}}]}}"#), &fonts()).unwrap_err().starts_with("bad_image"));
}

#[test]
fn narrow_table_keeps_its_width_and_tall_rows_are_refused() {
    let doc = format!(r##"{{{FONTS},"blocks":[{{"t":"table","w":120,"align":"center","cols":[1,1],"rows":[{{"cells":[{{"text":"Drug"}},{{"text":"Dose"}}]}}]}}]}}"##);
    let pdf = smd_pdf::run(&doc, &fonts()).expect("pdf");
    let p = out("narrow_table", &pdf);
    if let Some(t) = text(&p) { assert!(t.contains("Drug") && t.contains("Dose"), "{t}"); }
    let mut tall = String::new();
    for i in 0..120 { tall.push_str(&format!("line {i}\\n")); }
    let doc2 = format!(r##"{{{FONTS},"blocks":[{{"t":"table","cols":[1],"rows":[{{"cells":[{{"text":"{tall}"}}]}}]}}]}}"##);
    let e = smd_pdf::run(&doc2, &fonts()).err().expect("too tall");
    assert!(e.starts_with("too_tall:"), "{e}");
}

#[test]
fn a_number_is_never_cut_across_lines() {
    let doc = format!(r##"{{{FONTS},"blocks":[{{"t":"table","w":30,"cols":[1],"pad":0,"border":0,"rows":[{{"cells":[{{"text":"72.89 mL/min abcdefghijklmnop"}}]}}]}}]}}"##);
    let pdf = smd_pdf::run(&doc, &fonts()).expect("pdf");
    let p = out("number_not_cut", &pdf);
    if let Some(t) = text(&p) {
        let lines: Vec<&str> = t.lines().map(|l| l.trim()).filter(|l| !l.is_empty()).collect();
        assert!(lines.contains(&"72.89"), "{t}");
        assert!(lines.iter().filter(|l| l.len() < 8).count() >= 3, "a word with no digit is still cut: {t}");
    }
}

#[test]
fn stamp_is_on_every_page() {
    let mut blocks = String::new();
    for i in 0..150 { if i > 0 { blocks.push(','); } blocks.push_str(&format!(r#"{{"t":"text","text":"Line {i}"}}"#)); }
    let doc = format!(r##"{{{FONTS},"stamp":[{{"t":"text","text":"VERIFY-STAMP"}}],"blocks":[{blocks}]}}"##);
    let pdf = smd_pdf::run(&doc, &fonts()).expect("pdf");
    let p = out("stamp", &pdf);
    if let (Some(t), Some(n)) = (text(&p), pages(&p)) {
        assert!(n >= 2, "{n}");
        assert_eq!(t.matches("VERIFY-STAMP").count(), n, "{t}");
        assert!(t.contains("Line 149"));
    }
}
