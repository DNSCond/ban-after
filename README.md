# Ban After (u/ban-after)

## how to use

1. Add the app to your subreddit and go to modmail.
2. write "`!ban all`" then a space.
3. if you want to ban at an absolute date write `@"` the date and `"`.
4. if you want to ban later write a number followed by `d` for days, `ms` for milliseconds, `s` for seconds.
5. write a space them optionally `days=` and then a number of how many days to ban for.
6. anything after `banmessage:` will be considered content for the ban message as long as `banmessage:` is the first thing on a line.
7. any mention (u/{username}) before `banmessage:` are users to ban.

```
!ban all 15s 1 u/{username}

banmessage: 1. Add the app to your subreddit and go to modmail.
2. write "`!ban all`" then a space.
3. if you want to ban at an absolute date write `@"` the date and `"`.
4. if you want to ban later write a number followed by `d` for days, `ms` for milliseconds, `s` for seconds.
5. write a space them optionally `days=` and then a number of how many days to ban for.
6. anything after `banmessage:` will be considered content for the ban message as long as `banmessage:` is the first thing on a line.
```
