//! Stateless decisions for the BBS. The host retains all strings and data rows.
//! Keys are single lowercased UTF-16 units (zero for multi-unit keys).
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
#[derive(Debug, PartialEq, Eq)]
pub enum Menu {
    Ignore,
    Gate,
    Sections,
    FetchTopics,
    Files,
    FetchFiles,
    Door,
    Who,
    Chat,
    OfflineChat,
    Yell,
    Hangup,
}

#[wasm_bindgen]
pub fn menu(key: u16, online: bool, gate: bool, door: bool, live: bool) -> Menu {
    if gate {
        return Menu::Gate;
    }
    match char::from_u32(key.into()) {
        Some('m') if online => Menu::FetchTopics,
        Some('m') => Menu::Sections,
        Some('f') if online => Menu::FetchFiles,
        Some('f') => Menu::Files,
        Some('d') if door => Menu::Door,
        Some('w') if live => Menu::Who,
        Some('c') if live && online => Menu::Chat,
        Some('c') if live => Menu::OfflineChat,
        Some('y') => Menu::Yell,
        Some('g') => Menu::Hangup,
        _ => Menu::Ignore,
    }
}

#[wasm_bindgen]
#[derive(Debug, PartialEq, Eq)]
pub enum Read {
    Ignore,
    Topics,
    Next,
    Previous,
    End,
    Reply,
}

#[wasm_bindgen]
pub fn read_key(key: u16, post: u32, count: u32, online: bool) -> Read {
    match char::from_u32(key.into()) {
        Some('q') => Read::Topics,
        Some('n') if post < count.saturating_sub(1) => Read::Next,
        Some('n') => Read::End,
        Some('p') if post > 0 => Read::Previous,
        Some('r') if online => Read::Reply,
        _ => Read::Ignore,
    }
}

#[wasm_bindgen]
#[derive(Debug, PartialEq, Eq)]
pub enum Listing {
    Ignore,
    Back,
    Offline,
    Create,
    Invalid,
    Open,
    Fetch,
}

fn create_key(files: bool) -> u16 {
    u16::from(if files { b'u' } else { b'p' })
}

#[wasm_bindgen]
pub fn shortcut(key: u16, files: bool) -> bool {
    key == u16::from(b'q') || key == create_key(files)
}

/// A one-based decimal number, -1 for an empty line, NaN for other input.
/// Check bounds before narrowing so oversized selections cannot wrap.
#[wasm_bindgen]
pub fn listing(key: u16, number: f64, count: u32, files: bool, online: bool) -> Listing {
    match key {
        k if k == u16::from(b'q') => Listing::Back,
        k if k == create_key(files) && online => Listing::Create,
        k if k == create_key(files) => Listing::Offline,
        _ if number == -1.0 => Listing::Ignore,
        _ if !(1.0..=f64::from(count)).contains(&number) => Listing::Invalid,
        _ if online => Listing::Fetch,
        _ => Listing::Open,
    }
}

#[wasm_bindgen]
#[derive(Debug, PartialEq, Eq)]
pub enum Edit {
    Append,
    Abort,
    Empty,
    SubmitTopic,
    SubmitReply,
    Upload,
}

#[wasm_bindgen]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Draft {
    Topic,
    Reply,
    File,
}

#[wasm_bindgen]
pub fn edit(draft: Draft, slash_key: u16, has_body: bool) -> Edit {
    match char::from_u32(slash_key.into()) {
        Some('a') => Edit::Abort,
        Some('s') if !has_body => Edit::Empty,
        Some('s') => match draft {
            Draft::Topic => Edit::SubmitTopic,
            Draft::Reply => Edit::SubmitReply,
            Draft::File => Edit::Upload,
        },
        _ => Edit::Append,
    }
}

#[wasm_bindgen]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pending {
    Topics = "topics",
    Posts = "posts",
    Submit = "submit",
    Files = "files",
    Download = "download",
    Upload = "upload",
    Scores = "scores",
}

#[wasm_bindgen]
#[derive(Debug, PartialEq, Eq)]
pub enum Delivery {
    Ignore,
    Local,
    Dropped,
    Sections,
    Topics,
    Gone,
    Read,
    RestoreDraft,
    RefreshPosts,
    RefreshTopics,
    Files,
    Refused,
    Transfer,
    Aborted,
    RefreshFiles,
    Scores,
}

#[wasm_bindgen]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    Ok = "ok",
    Local = "local",
    Dropped = "no-carrier",
    Refused = "refused",
    Aborted = "aborted",
}

/// Expected indicates a matching wait screen (topics-refresh for Topics).
/// Detail means nonempty posts, a reply draft or a received file.
#[wasm_bindgen]
pub fn deliver(kind: Pending, result: Outcome, expected: bool, detail: bool) -> Delivery {
    use Pending::*;
    // Listings are unsolicited too. Posts historically process connection
    // errors even after leaving the thread, but ignore stale successes.
    if !expected && !matches!(kind, Topics | Posts | Files) {
        return Delivery::Ignore;
    }
    match result {
        Outcome::Local => return Delivery::Local,
        Outcome::Dropped => return Delivery::Dropped,
        Outcome::Refused if kind == Submit => return Delivery::RestoreDraft,
        Outcome::Refused => return Delivery::Refused,
        Outcome::Aborted => return Delivery::Aborted,
        _ => {}
    }
    match kind {
        Topics if expected => Delivery::Topics,
        Topics => Delivery::Sections,
        Posts if !expected => Delivery::Ignore,
        Posts if !detail => Delivery::Gone,
        Posts => Delivery::Read,
        Submit if detail => Delivery::RefreshPosts,
        Submit => Delivery::RefreshTopics,
        Download if detail => Delivery::Transfer,
        Files | Download => Delivery::Files,
        Upload => Delivery::RefreshFiles,
        Scores => Delivery::Scores,
        _ => Delivery::Ignore,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn gate_preempts_menu_and_features_require_support() {
        assert_eq!(menu(b'g'.into(), true, true, false, false), Menu::Gate);
        assert_eq!(menu(b'c'.into(), true, false, false, false), Menu::Ignore);
        assert_eq!(
            menu(b'c'.into(), false, false, false, true),
            Menu::OfflineChat
        );
        assert_eq!(menu(b'm'.into(), false, false, false, true), Menu::Sections);
        assert_eq!(
            menu(b'm'.into(), true, false, false, true),
            Menu::FetchTopics
        );
    }

    #[test]
    fn listing_checks_bounds_before_narrowing() {
        for number in [0.0, 3.0, 4294967297.0, f64::NAN, f64::INFINITY] {
            assert_eq!(listing(0, number, 2, false, true), Listing::Invalid);
        }
        assert_eq!(listing(0, 2.0, 2, true, false), Listing::Open);
        assert_eq!(listing(0, 2.0, 2, true, true), Listing::Fetch);
        for files in [true, false] {
            assert!(shortcut(create_key(files), files));
            assert!(!shortcut(create_key(!files), files));
            assert_eq!(
                listing(create_key(files), f64::NAN, 0, files, false),
                Listing::Offline
            );
        }
    }

    #[test]
    fn reader_respects_boundaries_and_local_mode() {
        assert_eq!(read_key(b'n'.into(), 0, 0, true), Read::End);
        assert_eq!(read_key(b'n'.into(), 0, 2, true), Read::Next);
        assert_eq!(read_key(b'p'.into(), 0, 2, true), Read::Ignore);
        assert_eq!(read_key(b'r'.into(), 1, 2, false), Read::Ignore);
        assert_eq!(read_key(b'r'.into(), 1, 2, true), Read::Reply);
    }

    #[test]
    fn save_and_refresh_depend_on_draft_kind() {
        for (draft, action) in [
            (Draft::File, Edit::Upload),
            (Draft::Topic, Edit::SubmitTopic),
            (Draft::Reply, Edit::SubmitReply),
        ] {
            assert_eq!(edit(draft, b's'.into(), false), Edit::Empty);
            assert_eq!(edit(draft, b's'.into(), true), action);
        }
        assert_eq!(
            deliver(Pending::Submit, Outcome::Refused, true, true),
            Delivery::RestoreDraft
        );
        assert_eq!(
            deliver(Pending::Submit, Outcome::Ok, true, true),
            Delivery::RefreshPosts
        );
        assert_eq!(
            deliver(Pending::Submit, Outcome::Ok, true, false),
            Delivery::RefreshTopics
        );
    }

    #[test]
    fn stale_post_errors_still_affect_the_connection() {
        use Pending::*;
        for kind in [Submit, Download, Upload, Scores] {
            assert_eq!(
                deliver(kind, Outcome::Local, false, false),
                Delivery::Ignore
            );
            assert_eq!(
                deliver(kind, Outcome::Dropped, false, false),
                Delivery::Ignore
            );
        }
        assert_eq!(deliver(Posts, Outcome::Ok, false, true), Delivery::Ignore);
        assert_eq!(
            deliver(Posts, Outcome::Local, false, false),
            Delivery::Local
        );
        assert_eq!(
            deliver(Posts, Outcome::Dropped, false, false),
            Delivery::Dropped
        );
    }
}
