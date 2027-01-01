// macOS batch worker. No player, microphone, recognizer, files or service fallback.
#import <AVFoundation/AVFoundation.h>
#import <Foundation/Foundation.h>
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <unistd.h>

// Refuse a bare invocation. The launcher also denies all Mach service lookup,
// file writes, network operations and microphone access in this process tree.
static BOOL isolated(void) {
    // Opening an existing source file without truncation must also be denied.
    int source = open("render.m", O_WRONLY);
    if (source >= 0) { close(source); return NO; }
    if (errno != EPERM) return NO;
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) return errno == EPERM;
    struct sockaddr_in local = { .sin_len = sizeof(local), .sin_family = AF_INET,
                                 .sin_addr.s_addr = htonl(INADDR_LOOPBACK) };
    int result = bind(fd, (struct sockaddr *)&local, sizeof(local));
    int error = errno;
    close(fd);
    return result < 0 && error == EPERM;
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (!isolated() || argc != 2) return 2;
        if (!strcmp(argv[1], "probe")) return 0;
        BOOL reply = !strcmp(argv[1], "reply");
        BOOL trial = !strcmp(argv[1], "trial");
        if (!reply && !trial && strcmp(argv[1], "reference")) return 2;
        NSString *key = reply ? @"com.apple.ttsbundle.siri_aaron_en-US_compact"
                              : @"com.apple.voice.compact.en-US.Samantha";
        AVSpeechSynthesisVoice *voice = [AVSpeechSynthesisVoice voiceWithIdentifier:key];
        if (![voice.identifier isEqualToString:key]) return 3;
        NSData *data = [[NSFileHandle fileHandleWithStandardInput] readDataOfLength:1025];
        NSString *text = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
        if (!text.length || data.length > 1024) return 4;
        AVSpeechUtterance *line = [AVSpeechUtterance speechUtteranceWithString:text];
        line.voice = voice;
        line.rate = trial ? 0.49f : 0.48f;
        AVSpeechSynthesizer *synth = [AVSpeechSynthesizer new];
        __block uint32_t rate = 0;
        __block size_t count = 0;
        [synth writeUtterance:line toBufferCallback:^(AVAudioBuffer *buffer) {
            AVAudioPCMBuffer *pcm = (AVAudioPCMBuffer *)buffer;
            if (pcm.frameLength <= 1) exit(count > rate / 10 ? 0 : 5);
            if (!pcm.floatChannelData || pcm.format.channelCount != 1) exit(6);
            uint32_t hz = (uint32_t)pcm.format.sampleRate;
            if (hz < 16000 || hz > 48000 || (rate && rate != hz)) exit(7);
            if (!rate) {
                rate = hz;
                if (fwrite(&rate, sizeof(rate), 1, stdout) != 1) exit(8);
            }
            count += pcm.frameLength;
            if (count > 20 * rate ||
                fwrite(pcm.floatChannelData[0], sizeof(float), pcm.frameLength, stdout) != pcm.frameLength) exit(9);
        }];
        [[NSRunLoop mainRunLoop] runUntilDate:[NSDate dateWithTimeIntervalSinceNow:8]];
        return 10;
    }
}
