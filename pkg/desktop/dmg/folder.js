// Makes the disk's Applications folder: a Finder alias with leech's own icon. A symlink can't have an icon.
// usage: osascript -l JavaScript folder.js ICON.png OUT
ObjC.import('AppKit')

function run([icon, out]) {
  const forAliasFiles = 1 << 10
  const link = $.NSURL.fileURLWithPath('/Applications')
    .bookmarkDataWithOptionsIncludingResourceValuesForKeysRelativeToURLError(forAliasFiles, $(), $(), null)
  if (link.isNil()) throw new Error('could not make a link to /Applications')

  // The link names the disk of the Mac that made it. Other Macs find the folder by its path, so blank the disk's id.
  const bytes = $.NSMutableData.dataWithData(link)
  const root = $.NSURL.fileURLWithPath('/')
  const value = Ref()
  root.getResourceValueForKeyError(value, $.NSURLVolumeUUIDStringKey, null)
  const find = $(ObjC.unwrap(value[0])).dataUsingEncoding($.NSUTF8StringEncoding)
  const at = bytes.rangeOfDataOptionsRange(find, 0, $.NSMakeRange(0, bytes.length))
  if (Number(at.length) !== 36) throw new Error('could not find the disk id in the link')
  bytes.replaceBytesInRangeWithBytes(at, $('00000000-0000-0000-0000-000000000000').dataUsingEncoding($.NSUTF8StringEncoding).bytes)

  if (!$.NSURL.writeBookmarkDataToURLOptionsError(bytes, $.NSURL.fileURLWithPath(out), 0, null)) throw new Error('could not write ' + out)
  const picture = $.NSImage.alloc.initWithContentsOfFile(icon)
  if (!$.NSWorkspace.sharedWorkspace.setIconForFileOptions(picture, out, 0)) throw new Error('could not set the icon of ' + out)
}
